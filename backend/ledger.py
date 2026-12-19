"""Transactional append-only feed observations and point-in-time replay."""

from contextlib import contextmanager
from datetime import datetime, timedelta
from hashlib import sha256
import json
import sqlite3

from .feed import FEEDS, FeedError, parse_cutoff, parse_feed, utc

FIXTURE = "fixture:replay"
STALE_AFTER = timedelta(minutes=5)
SCHEMA = """
CREATE TABLE IF NOT EXISTS polls (
    id INTEGER PRIMARY KEY,
    stream TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    generated_at TEXT,
    status TEXT NOT NULL CHECK (status IN ('ok', 'failed')),
    digest TEXT,
    event_count INTEGER,
    new_versions INTEGER,
    error TEXT,
    UNIQUE(stream, observed_at)
);
CREATE TABLE IF NOT EXISTS versions (
    id INTEGER PRIMARY KEY,
    stream TEXT NOT NULL,
    event_id TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    first_observed_at TEXT NOT NULL,
    digest TEXT NOT NULL,
    payload TEXT NOT NULL,
    UNIQUE(stream, event_id, digest),
    UNIQUE(stream, event_id, revision)
);
CREATE INDEX IF NOT EXISTS version_cutoffs ON versions(stream, first_observed_at);
CREATE TABLE IF NOT EXISTS poll_events (
    poll_id INTEGER NOT NULL REFERENCES polls(id),
    version_id INTEGER NOT NULL REFERENCES versions(id),
    PRIMARY KEY(poll_id, version_id)
);
"""


class NoObservation(LookupError):
    """No validated poll exists at the requested point in time."""


def connect(path):
    db = sqlite3.connect(path, timeout=20, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript(SCHEMA)
    return db


@contextmanager
def transaction(db, write=False):
    db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
    try:
        yield
        db.commit()
    except BaseException:
        db.rollback()
        raise


def source_url(stream):
    if stream == FIXTURE:
        return None
    if stream not in FEEDS:
        raise FeedError("Feed is not on the USGS allowlist")
    return FEEDS[stream]


def record_failure(db, stream, observed_at, error):
    source_url(stream)
    when = parse_cutoff(observed_at)
    with transaction(db, write=True):
        db.execute("""
            INSERT INTO polls (stream, observed_at, status, error)
            VALUES (?, ?, 'failed', ?)
            ON CONFLICT(stream, observed_at) DO NOTHING
        """, (stream, when, str(error)[:320]))


def ingest(db, stream, raw, observed_at):
    """Append a whole validated poll, or reject everything. Same poll is idempotent."""
    source_url(stream)
    when = parse_cutoff(observed_at)
    generated_at, events = parse_feed(raw, fixture=stream == FIXTURE)
    digest = sha256(raw).hexdigest()
    with transaction(db, write=True):
        prior = db.execute("""
            SELECT digest, status, event_count, new_versions FROM polls
            WHERE stream=? AND observed_at=?
        """, (stream, when)).fetchone()
        if prior is not None:
            if prior["status"] == "ok" and prior["digest"] == digest:
                return {"stream": stream, "observed_at": when, "status": "replayed",
                        "event_count": prior["event_count"], "new_versions": prior["new_versions"]}
            raise FeedError("Observation timestamp already used for a different poll")

        if db.execute("SELECT 1 FROM polls WHERE stream=? AND observed_at>? LIMIT 1",
                      (stream, when)).fetchone():
            raise FeedError("Append observations in chronological order for each feed")

        run = db.execute("""
            INSERT INTO polls (stream, observed_at, generated_at, status, digest, event_count)
            VALUES (?, ?, ?, 'ok', ?, ?)
        """, (stream, when, generated_at, digest, len(events))).lastrowid
        new_versions = 0
        for event in events:
            payload = json.dumps(event, separators=(",", ":"), sort_keys=True, ensure_ascii=True, allow_nan=False)
            fingerprint = sha256(payload.encode()).hexdigest()
            prior_version = db.execute("""
                SELECT id FROM versions WHERE stream=? AND event_id=? AND digest=?
            """, (stream, event["id"], fingerprint)).fetchone()
            if prior_version is None:
                version_id = db.execute("""
                    INSERT INTO versions (stream, event_id, revision, first_observed_at, digest, payload)
                    SELECT ?, ?, COALESCE(MAX(revision), 0) + 1, ?, ?, ?
                    FROM versions WHERE stream=? AND event_id=?
                """, (stream, event["id"], when, fingerprint, payload, stream, event["id"])).lastrowid
                new_versions += 1
            else:
                version_id = prior_version["id"]
            db.execute("INSERT INTO poll_events VALUES (?, ?)", (run, version_id))

        db.execute("UPDATE polls SET new_versions=? WHERE id=?", (new_versions, run))
    return {"stream": stream, "observed_at": when, "status": "ok",
            "event_count": len(events), "new_versions": new_versions}


def datetime_utc(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def snapshot(db, stream, as_of=None, now=None):
    """Return the exact membership and normalized values from the latest successful poll."""
    url = source_url(stream)
    cutoff = parse_cutoff(as_of) if as_of is not None else utc(now)
    with transaction(db):
        head = db.execute("""
            SELECT * FROM polls WHERE stream=? AND status='ok' AND observed_at<=?
            ORDER BY observed_at DESC LIMIT 1
        """, (stream, cutoff)).fetchone()
        if head is None:
            raise NoObservation("No successful feed observation at or before this time")
        last_error = db.execute("""
            SELECT observed_at, error FROM polls WHERE stream=? AND status='failed'
                AND observed_at>? AND observed_at<=? ORDER BY observed_at DESC LIMIT 1
        """, (stream, head["observed_at"], cutoff)).fetchone()
        counts = db.execute("""
            SELECT COUNT(*) AS total, COUNT(DISTINCT event_id) AS unique_events FROM versions
            WHERE stream=? AND first_observed_at<=?
        """, (stream, head["observed_at"])).fetchone()
        rows = db.execute("""
            SELECT v.payload, v.revision, v.first_observed_at, (
                SELECT MIN(y.first_observed_at) FROM versions y
                WHERE y.stream=v.stream AND y.event_id=v.event_id
            ) AS first_seen_at
            FROM poll_events a JOIN versions v ON v.id=a.version_id
            WHERE a.poll_id=?
        """, (head["id"],)).fetchall()
        history = db.execute("""
            SELECT observed_at, generated_at, event_count, new_versions FROM polls
            WHERE stream=? AND status='ok' AND observed_at<=?
            ORDER BY observed_at DESC LIMIT 120
        """, (stream, cutoff)).fetchall()
    events = []
    for row in rows:
        event = json.loads(row["payload"])
        events.append({**event, "revision": row["revision"], "first_seen_at": row["first_seen_at"],
                       "version_first_seen_at": row["first_observed_at"], "observed_at": head["observed_at"]})
    events.sort(key=lambda e: (e["time"], e["id"]), reverse=True)

    age_seconds = max(0, int((datetime_utc(cutoff) - datetime_utc(head["generated_at"])).total_seconds()))
    fixture = stream == FIXTURE
    if fixture:
        freshness = "sample"
    elif as_of is not None:
        freshness = "historical"
    elif last_error or age_seconds > STALE_AFTER.total_seconds():
        freshness = "stale"
    else:
        freshness = "fresh"
    return {
        "schema_version": 1,
        "source": {
            "name": "Synthetic training fixture" if fixture else "USGS Earthquake Hazards Program",
            "mode": "fixture" if fixture else "live",
            "feed": stream,
            "url": url,
            "generated_at": head["generated_at"],
            "freshness": freshness,
            "age_seconds_at_cutoff": age_seconds,
            "last_failure": dict(last_error) if last_error is not None else None,
        },
        "observed_at": head["observed_at"],
        "as_of": cutoff if as_of is not None else head["observed_at"],
        "events": events,
        "stats": {
            "event_count": len(events),
            "version_count": counts["total"],
            "revision_count": counts["total"] - counts["unique_events"],
            "distinct_events_observed": counts["unique_events"],
            "new_versions_in_poll": head["new_versions"],
        },
        "polls": [dict(poll) for poll in reversed(history)],
    }


def event_history(db, stream, event_id, as_of=None):
    """List versions acquired as of the cutoff, including versions no longer in the feed."""
    source_url(stream)
    cutoff = parse_cutoff(as_of) if as_of is not None else utc()
    rows = db.execute("""
        SELECT payload, revision, first_observed_at FROM versions
        WHERE stream=? AND event_id=? AND first_observed_at<=? ORDER BY revision
    """, (stream, event_id, cutoff)).fetchall()
    return [{"revision": row["revision"], "version_first_seen_at": row["first_observed_at"],
             **json.loads(row["payload"])} for row in rows]


def audit(db, stream, limit=20):
    """Include both successful and failed requests without exposing raw upstream payloads."""
    source_url(stream)
    rows = db.execute("""
        SELECT observed_at, generated_at, status, event_count, new_versions, error FROM polls
        WHERE stream=? ORDER BY observed_at DESC LIMIT ?
    """, (stream, min(120, max(1, limit)))).fetchall()
    return [dict(row) for row in rows]
