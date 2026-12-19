# SeismoTrace ingestion and replay

This is an **observed-time catalog viewer**, not a prediction model or an emergency-alert system. The Python ledger and the hosted browser have different persistence: the CLI writes SQLite on your machine; a static website does not run the Python process or collect on behalf of all users.

## Reproduce the backend

Python 3.10+; standard library only. Run from the repository root.

```sh
# No network: seed a reproducible, explicitly synthetic series.
python -m backend.cli --db replay.sqlite3 seed
python -m backend.cli --db replay.sqlite3 export --feed fixture --as-of 2025-03-15T12:12:59Z
python -m backend.cli --db replay.sqlite3 history sample-jp --feed fixture
python -m backend.cli sample --output replay.json

# Network: retrieve and retain one actual USGS observation, then audit it.
python -m backend.cli --db usgs.sqlite3 poll --feed all_hour --output live-snapshot.json
python -m backend.cli --db usgs.sqlite3 audit --feed all_hour

# Continuous local sampling; Ctrl-C stops the process.
python -m backend.cli --db usgs.sqlite3 poll --feed all_day --count 0 --every 60

# The tests never require USGS connectivity.
python -m unittest discover -s tests -v
```

The exact live counts vary; at 2026-12-19 15:51 UTC an actual `all_hour` poll succeeded with 4 events. That sample is a smoke test, not a performance benchmark. Network transport, validation failures and partial bodies may leave no successful observation. The CLI exits nonzero on a failed final fetch. A last-good export, if available, is marked stale and includes the failure time; a clean start with a failure emits no fake live snapshot.

## Time semantics: what could an observer have known?

| Timestamp | Meaning |
| --- | --- |
| `event.time` | USGS earthquake origin estimate; may later change |
| `event.updated` | Timestamp USGS assigns to an upstream update; does not establish when SeismoTrace observed it |
| `source.generated_at` | When USGS generated that feed document |
| `observed_at` | When this installation received the complete feed body |
| `as_of` | Replay selects the latest successful poll with observation time **at or before** this cutoff |

An event enters replay at the poll that observed it, never earlier based on the provider timestamp. Replay reconstructs that poll's **exact membership and tracked fields**, not all earthquakes known to USGS. A disappearance from a rolling feed does not imply an event was deleted (it may no longer be in the time window). A failed poll is an audit record, not an empty feed. A successfully validated empty feed is a real empty snapshot. Cached/provider-regressed payloads are replayed as observed, without inventing corrected or interpolated states.

**Fixture example:** The invented `sample-jp` event appears as M4.8 at 12:05 UTC. The revision's upstream timestamp is 12:08:10, but a 12:12:59 replay still returns M4.8. The first poll carrying M4.5 arrived at 12:13. A 12:19 poll shows M4.6. The four fixtures intentionally simulate different membership; none are earthquake reports. They live in a stream separate from real feeds, cannot overwrite a real observation, and have no real event links.

## Storage and invariants

```text
Fixed USGS feed → bounded fetch → full GeoJSON validation → one SQLite transaction
                                                             ├─ polls: attempt + clocks
                                                             ├─ versions: immutable projection
                                                             └─ poll_events: point-in-time membership
           Portable JSON ← indexed inclusive cutoff query ← persisted SQLite ledger
```

- **One unit of commit.** Poll, new versions and membership commit together; a database error rolls all of them back. Writers serialize with `BEGIN IMMEDIATE`; readers reproduce one consistent view in WAL mode on a local disk.
- **Stable version identity.** Canonical JSON of the normalized fields is digested per feed and event ID. Repeated or resurfacing versions reuse the existing integer revision; two changed values at the same reported upstream timestamp still create different versions.
- **Timestamp identity.** Re-ingesting the same feed and observation time with identical payload bytes is safe. Different bytes at that key are rejected, and successful observations must append in chronological order for a feed.
- **Freshness.** For the newest retained view, feed age over five minutes or a newer failure yields `source.freshness: "stale"`. Explicit historical views show `"historical"`, and fixture views show `"sample"`. Last failure is included when known at the requested cutoff.
- **Narrow trust boundary.** Backend requests only allowlisted HTTPS endpoints, refuses redirects, limits input size, rejects malformed collections and publishes only normalized fields with verified USGS event link origins. Null magnitude stays null, not zero.

## Deliberate limits

The ledger records no periods before its first successful poll and may miss updates between polls. Deduplication and revision numbering are scoped to each feed; the same event seen in different feeds is not joined automatically. The archive is append-only with no pruning command; storage grows with successful polls and their event memberships. Use a bounded experiment or monitor the database size before continuous polling. This is a local portfolio prototype, not a durable hosted archive or a high-availability service.

Provider: [USGS GeoJSON Summary Format](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php).
