from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from backend import cli
from backend.feed import FEEDS, FeedError, fetch, parse_cutoff, parse_feed
from backend.fixture import passes, seed
from backend.ledger import FIXTURE, NoObservation, audit, connect, event_history, ingest, snapshot

STEP1, STEP2, STEP3, STEP4 = list(passes())
FEED = "all_hour"


class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.db = connect(":memory:")
        self.addCleanup(self.db.close)

    def test_observed_cutoff_inclusive_not_event_or_publish_time(self):
        seed(self.db)
        before = snapshot(self.db, FIXTURE, "2025-03-15T12:12:59Z")
        after = snapshot(self.db, FIXTURE, STEP3[0])
        by_id = lambda frame: {event["id"]: event for event in frame["events"]}
        self.assertEqual(by_id(before)["sample-jp"]["magnitude"], 4.8)
        self.assertEqual(by_id(after)["sample-jp"]["magnitude"], 4.5)
        self.assertEqual(after["stats"]["revision_count"], 1)
        self.assertNotIn(parse_cutoff(STEP3[0]), [row["observed_at"] for row in before["polls"]])
        self.assertEqual(len(before["polls"]), 2)
        with self.assertRaises(NoObservation):
            snapshot(self.db, FIXTURE, "2025-03-15T12:04:59Z")

    def test_replay_uses_original_feed_membership_and_no_future_leakage(self):
        seed(self.db)
        original = snapshot(self.db, FIXTURE, STEP1[0])
        final = snapshot(self.db, FIXTURE, STEP4[0])
        self.assertEqual({e["id"] for e in original["events"]}, {"sample-jp", "sample-mx"})
        self.assertEqual({e["id"] for e in final["events"]}, {"sample-jp", "sample-ca", "sample-cl"})
        self.assertEqual(original["stats"]["version_count"], 2)
        self.assertEqual(final["stats"]["version_count"], 6)
        self.assertTrue(all(e["url"] is None for e in original["events"]))

    def test_event_revision_stability_and_stream_isolation(self):
        seed(self.db)
        first = snapshot(self.db, FIXTURE, STEP1[0])
        seed(self.db)
        self.assertEqual(first, snapshot(self.db, FIXTURE, STEP1[0]))
        v = event_history(self.db, FIXTURE, "sample-jp", STEP3[0])
        self.assertEqual([item["revision"] for item in v], [1, 2])
        self.assertEqual([item["depth_km"] for item in v], [38.0, 31.5])
        self.assertEqual(event_history(self.db, FEED, "sample-jp"), [])
        with self.assertRaises(NoObservation):
            snapshot(self.db, FEED)

    def test_repeated_observation_adds_a_poll_but_not_a_version(self):
        ingest(self.db, FIXTURE, STEP1[1], STEP1[0])
        reply = ingest(self.db, FIXTURE, STEP1[1], STEP2[0])
        self.assertEqual(reply["new_versions"], 0)
        self.assertEqual(snapshot(self.db, FIXTURE, STEP2[0])["stats"]["version_count"], 2)
        replay = ingest(self.db, FIXTURE, STEP1[1], STEP2[0])
        self.assertEqual(replay["status"], "replayed")
        self.assertEqual(len(audit(self.db, FIXTURE)), 2)

    def test_old_provider_view_can_return_without_creating_a_revision(self):
        ingest(self.db, FIXTURE, STEP1[1], STEP1[0])
        ingest(self.db, FIXTURE, STEP3[1], STEP3[0])
        ingest(self.db, FIXTURE, STEP1[1], STEP4[0])
        returned = snapshot(self.db, FIXTURE, STEP4[0])
        japan = next(e for e in returned["events"] if e["id"] == "sample-jp")
        self.assertEqual((japan["revision"], japan["magnitude"]), (1, 4.8))
        self.assertEqual(returned["stats"]["revision_count"], 1)
        self.assertEqual(returned["stats"]["new_versions_in_poll"], 0)

    def test_distinct_changes_with_same_upstream_time_become_new_versions(self):
        ingest(self.db, FIXTURE, *STEP1[::-1])
        data = json.loads(STEP1[1])
        data["features"][0]["properties"]["mag"] = 4.7
        ingest(self.db, FIXTURE, json.dumps(data).encode(), STEP2[0])
        self.assertEqual([e["magnitude"] for e in event_history(self.db, FIXTURE, "sample-jp")],
                         [4.8, 4.7])

    def test_rejects_different_payload_same_time_and_out_of_order_append(self):
        ingest(self.db, FIXTURE, STEP2[1], STEP2[0])
        with self.assertRaisesRegex(FeedError, "already used"):
            ingest(self.db, FIXTURE, STEP1[1], STEP2[0])
        with self.assertRaisesRegex(FeedError, "chronological"):
            ingest(self.db, FIXTURE, STEP1[1], STEP1[0])
        self.assertEqual(len(audit(self.db, FIXTURE)), 1)

    def test_partial_ingestion_rolls_back_transaction(self):
        self.db.executescript("""
            CREATE TRIGGER fail_one BEFORE INSERT ON versions
            WHEN NEW.event_id='sample-mx' BEGIN SELECT RAISE(ABORT,'simulated'); END;
        """)
        with self.assertRaises(sqlite3.IntegrityError):
            ingest(self.db, FIXTURE, STEP1[1], STEP1[0])
        self.assertEqual(audit(self.db, FIXTURE), [])
        self.assertEqual(event_history(self.db, FIXTURE, "sample-jp"), [])

    def test_stale_cache_retained_after_failed_validation(self):
        ingest(self.db, FEED, STEP1[1], STEP1[0])
        with patch.object(cli, "fetch", return_value=b"<not json>"), patch.object(cli, "utc", return_value=STEP2[0]):
            result, view = cli.poll(self.db, FEED)
        self.assertEqual(result["status"], "failed")
        self.assertEqual(view["source"]["freshness"], "stale")
        self.assertEqual(view["source"]["mode"], "live")
        self.assertEqual(view["observed_at"], parse_cutoff(STEP1[0]))
        self.assertEqual(view["stats"]["event_count"], 2)
        self.assertEqual(audit(self.db, FEED)[0]["status"], "failed")
        early = snapshot(self.db, FEED, STEP1[0])
        self.assertIsNone(early["source"]["last_failure"])

    def test_freshness_without_failure_and_rejection_before_first_poll(self):
        with patch.object(cli, "fetch", side_effect=FeedError("offline")), patch.object(cli, "utc", return_value=STEP1[0]):
            self.assertIsNone(cli.poll(self.db, FEED)[1])
        ingest(self.db, FEED, STEP1[1], STEP2[0])
        view = snapshot(self.db, FEED, now=datetime(2025, 3, 15, 12, 12, tzinfo=timezone.utc))
        self.assertEqual(view["source"]["freshness"], "stale")
        self.assertIsNone(view["source"]["last_failure"])

    def test_empty_success_removes_events_from_view_but_keeps_history(self):
        ingest(self.db, FIXTURE, STEP1[1], STEP1[0])
        payload = json.loads(STEP2[1])
        payload["features"] = []
        payload["metadata"]["count"] = 0
        ingest(self.db, FIXTURE, json.dumps(payload).encode(), STEP2[0])
        self.assertEqual(snapshot(self.db, FIXTURE, STEP2[0])["events"], [])
        self.assertEqual(len(event_history(self.db, FIXTURE, "sample-jp")), 1)

    def test_cli_replay_fixture_matches_export_and_bundled_asset(self):
        with tempfile.TemporaryDirectory() as temp:
            db = str(Path(temp) / "seismo.db")
            output = str(Path(temp) / "replay.json")
            base = [sys.executable, "-m", "backend.cli", "--db", db]
            subprocess.run([*base, "sample", "--output", output], check=True, capture_output=True)
            subprocess.run([*base, "seed"], check=True, capture_output=True)
            packet = json.loads(Path(output).read_text(encoding="utf-8"))
            exp = subprocess.check_output([*base, "export", "--feed", "fixture", "--as-of", STEP3[0]])
            self.assertEqual(json.loads(exp), packet["snapshots"][2])
            self.assertEqual(packet["kind"], "seismotrace-replay")
            bundled = Path(__file__).resolve().parents[1] / "dist" / "replay.json"
            self.assertEqual(packet, json.loads(bundled.read_text(encoding="utf-8")))
            self.assertTrue(all(s["source"]["freshness"] == "sample" for s in packet["snapshots"]))


class FeedTests(unittest.TestCase):
    def test_clock_normalization(self):
        self.assertEqual(parse_cutoff("2025-03-15T17:35:00+05:30"),
                         "2025-03-15T12:05:00.000000Z")
        with self.assertRaises(FeedError):
            parse_cutoff("2025-03-15T17:35:00")

    def test_url_allowlist_is_applied_before_network(self):
        self.assertTrue(all(url.startswith("https://earthquake.usgs.gov/") for url in FEEDS.values()))
        with self.assertRaisesRegex(FeedError, "allowlist"):
            fetch("https://other.example/")

    def test_rejects_bad_collection_atomically(self):
        for modifier in [
            lambda p: p["metadata"].update(count=99),
            lambda p: p["metadata"].update(status=429),
            lambda p: p["features"][0]["geometry"].update(coordinates=[182, 0, 5]),
            lambda p: p["features"][1].update(id=p["features"][0]["id"]),
            lambda p: p["features"][0]["properties"].update(tsunami=True),
        ]:
            value = json.loads(STEP1[1])
            modifier(value)
            with self.subTest(modifier=modifier), self.assertRaises(FeedError):
                parse_feed(json.dumps(value).encode())
        for raw in (b'{"x":1,"x":2}', b'{"x":NaN}', b'<not json>'):
            with self.subTest(raw=raw), self.assertRaises(FeedError):
                parse_feed(raw)

    def test_nullable_magnitude_and_only_safe_external_event_urls(self):
        value = json.loads(STEP1[1])
        safe = "https://earthquake.usgs.gov/earthquakes/eventpage/us123"
        deceptive = "https://earthquake.usgs.gov@elsewhere.example/earthquakes/eventpage/us123"
        value["features"][0]["properties"].update(url=safe, mag=None)
        value["features"][1]["properties"].update(url=deceptive)
        _, events = parse_feed(json.dumps(value).encode())
        self.assertIsNone(events[0]["magnitude"])
        self.assertEqual(events[0]["url"], safe)
        self.assertIsNone(events[1]["url"])
