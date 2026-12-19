"""Invented events and observation times for the reproducible replay walkthrough."""

from datetime import datetime
import json

from .ledger import FIXTURE, ingest, snapshot


def timestamp(value):
    return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() * 1000)


def feature(key, title, magnitude, longitude, latitude, depth, happened, updated, *, reviewed=False):
    return {
        "type": "Feature", "id": "sample-" + key,
        "properties": {
            "title": title, "place": title.removeprefix("Training event: "), "mag": magnitude,
            "time": timestamp(happened), "updated": timestamp(updated),
            "status": "reviewed" if reviewed else "automatic", "type": "earthquake", "tsunami": 0,
        },
        "geometry": {"type": "Point", "coordinates": [longitude, latitude, depth]},
    }


def passes():
    japan = feature("jp", "Training event: offshore Japan", 4.8, 144.22, 39.6, 38.0,
                    "2025-03-15T12:01:15Z", "2025-03-15T12:02:00Z")
    mexico = feature("mx", "Training event: southern Mexico", 3.6, -96.6, 15.65, 20.0,
                     "2025-03-15T11:54:30Z", "2025-03-15T11:56:00Z")
    california = feature("ca", "Training event: northern California", 2.1, -122.64, 38.82, 4.3,
                         "2025-03-15T12:10:00Z", "2025-03-15T12:10:40Z")
    chile = feature("cl", "Training event: offshore Chile", 4.2, -73.98, -39.91, 19.0,
                    "2025-03-15T12:15:20Z", "2025-03-15T12:16:00Z")
    revised = feature("jp", "Training event: offshore Japan", 4.5, 144.08, 39.66, 31.5,
                      "2025-03-15T12:01:16Z", "2025-03-15T12:08:10Z", reviewed=True)
    revised_again = feature("jp", "Training event: offshore Japan", 4.6, 144.10, 39.65, 33.0,
                            "2025-03-15T12:01:16Z", "2025-03-15T12:17:05Z", reviewed=True)
    steps = [
        ("2025-03-15T12:05:00Z", "2025-03-15T12:04:55Z", [japan, mexico]),
        ("2025-03-15T12:12:00Z", "2025-03-15T12:11:49Z", [japan, california, mexico]),
        ("2025-03-15T12:13:00Z", "2025-03-15T12:12:56Z", [revised, california, mexico]),
        ("2025-03-15T12:19:00Z", "2025-03-15T12:18:57Z", [revised_again, california, chile]),
    ]
    for observed_at, generated, features in steps:
        collection = {"type": "FeatureCollection",
                      "metadata": {"generated": timestamp(generated), "status": 200, "count": len(features)},
                      "features": features}
        yield observed_at, json.dumps(collection, sort_keys=True).encode()


def seed(db):
    return [ingest(db, FIXTURE, data, date) for date, data in passes()]


def replay_series(db):
    seed(db)
    return {"schema_version": 1, "kind": "seismotrace-replay",
            "snapshots": [snapshot(db, FIXTURE, as_of=date) for date, _ in passes()]}
