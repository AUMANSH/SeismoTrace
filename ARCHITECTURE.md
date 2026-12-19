# Design notes

## The question

**What did the catalog show at the time, and what changed afterward?**

An earthquake's source event time, the agency's revision time, and this
application's observation time are different clocks. A later magnitude or
location update should not silently rewrite an earlier view. SeismoTrace is
an engineering observatory for that distinction. It is not an emergency alert,
early-warning, forecasting, risk scoring, or damage assessment system.

## Two execution paths

```text
                 USGS real-time GeoJSON catalog feeds
                           |                    |
                 Browser fetch             Python ingest
                           |                    |
                 Normalize / filter       Validate + account
                           |              for repeated records
                 Map / timeline /               |
                 revision changes         SQLite revision ledger
                           |                    |
                 Browser-only state      Point-in-time replay export
                           |                    |
                           +------ snapshot import
```

The public site reads the official feed without collecting visitor location
or requiring any credentials. It refreshes while open, not as a promise of
unattended background monitoring. The deployable static surface does not run
the Python process. Durable, cross-session observation requires running that
backend in an environment with persistent storage.

## Failure and correctness model

- A feed can be reachable and still stale. Surface upstream generation and
  local fetch times separately; a fallback must not be presented as live.
- An event missing from a short rolling window is not proof of deletion.
- Source coverage varies by network and over time. A chart of catalog entries
  is a chart of *reported entries*, not ground truth about all events.
- Use bounded public endpoints, timeouts, static assets, and explicit source
  attribution. Data provenance matters more here than adding an LLM label.
- Absolute replay is limited by retained observations. The system cannot
  show a revision it never received. Do not infer a full historical ledger
  from one current USGS snapshot.

## How to review

1. On the hosted site, confirm a feed refresh shows its source and timestamp.
2. Filter the event stream, play a window back, and open a source record.
3. In the Python workflow, ingest two distinct observations of a source record.
4. Replay at a cutoff before the second observation, then afterward.
5. Verify the earlier state remains reproducible and rerunning the same input
   does not inflate the version count.

## What I would measure next

- Upstream-to-local latency and age of the last successful refresh, separately.
- Event rejection rate and revision distribution over a known observation window.
- Replay correctness on fixture snapshots that include out-of-order observations.
- Browser time to render at fixed event sizes, labeled as a local benchmark.
