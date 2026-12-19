"""Local CLI for verified USGS feed polling and observed-time replay."""

import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import sys
from tempfile import NamedTemporaryFile
import time

from .feed import FEEDS, FeedError, fetch, utc
from .fixture import replay_series, seed
from .ledger import FIXTURE, NoObservation, audit, connect, event_history, ingest, record_failure, snapshot


def dump(value, output=None):
    text = json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if not output:
        print(text, end="")
        return
    path = Path(output)
    tmp_path = None
    try:
        with NamedTemporaryFile(mode="w", encoding="utf-8", delete=False, dir=path.parent) as temp:
            tmp_path = Path(temp.name)
            temp.write(text)
        tmp_path.replace(path)
    finally:
        if tmp_path:
            tmp_path.unlink(missing_ok=True)


def poll(db, feed):
    """Return an audit status and, when available, a retained last-good snapshot."""
    try:
        raw = fetch(feed)
        observed_at = utc()
        result = ingest(db, feed, raw, observed_at)
    except FeedError as exc:
        observed_at = utc()
        record_failure(db, feed, observed_at, exc)
        result = {"status": "failed", "error": str(exc), "observed_at": observed_at, "stream": feed}
    try:
        view = snapshot(db, feed)
    except NoObservation:
        view = None
    return result, view


def build_parser():
    root = argparse.ArgumentParser(description=__doc__)
    root.add_argument("--db", default="seismotrace.sqlite3", help="SQLite database file")
    sub = root.add_subparsers(dest="action", required=True)

    live = sub.add_parser("poll", help="fetch and retain an official USGS summary feed")
    live.add_argument("--feed", choices=FEEDS, default="all_day")
    live.add_argument("--count", type=int, default=1, help="number of polls, 0 for continuous")
    live.add_argument("--every", type=int, default=60, help="seconds between polls, minimum 60 when repeating")
    live.add_argument("--output", type=Path, help="write latest last-good snapshot JSON atomically (overwrite)")

    exp = sub.add_parser("export", help="show exact feed view at a historical observation cutoff")
    exp.add_argument("--feed", choices=[*FEEDS, "fixture"], default="all_day")
    exp.add_argument("--as-of", help="inclusive ISO 8601 cutoff with time zone")
    exp.add_argument("--output", type=Path, help="write snapshot JSON atomically (overwrite)")

    hist = sub.add_parser("history", help="show distinct versions of one event")
    hist.add_argument("event_id")
    hist.add_argument("--feed", choices=[*FEEDS, "fixture"], default="all_day")
    hist.add_argument("--as-of", help="inclusive ISO 8601 cutoff with time zone")

    trails = sub.add_parser("audit", help="show successful and failed feed observations")
    trails.add_argument("--feed", choices=[*FEEDS, "fixture"], default="all_day")
    trails.add_argument("--limit", type=int, default=20)

    sub.add_parser("seed", help="retain the synthetic observations in a separate ledger stream")
    sample = sub.add_parser("sample", help="generate portable synthetic replay JSON using a transient ledger")
    sample.add_argument("--output", type=Path, help="write replay series JSON atomically (overwrite)")
    return root


def main():
    parser = build_parser()
    args = parser.parse_args()
    feed = getattr(args, "feed", None)
    if feed == "fixture":
        feed = FIXTURE
    try:
        with closing(connect(":memory:" if args.action == "sample" else args.db)) as db:
            if args.action == "poll":
                if args.count < 0 or (args.count != 1 and args.every < 60):
                    parser.error("repeat polling requires count >= 0 and an interval of at least 60 seconds")
                runs = 0
                while args.count == 0 or runs < args.count:
                    result, view = poll(db, feed)
                    if args.output and view is not None:
                        dump(view, args.output)
                    dump(result)
                    runs += 1
                    if args.count == 0 or runs < args.count:
                        time.sleep(args.every)
                return 1 if result["status"] == "failed" else 0
            if args.action == "export":
                dump(snapshot(db, feed, args.as_of), args.output)
            elif args.action == "history":
                dump(event_history(db, feed, args.event_id, args.as_of))
            elif args.action == "audit":
                dump(audit(db, feed, args.limit))
            elif args.action == "seed":
                dump(seed(db))
            elif args.action == "sample":
                dump(replay_series(db), args.output)
    except KeyboardInterrupt:
        return 130
    except (NoObservation, ValueError, OSError, sqlite3.Error) as exc:
        print(f"SeismoTrace: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
