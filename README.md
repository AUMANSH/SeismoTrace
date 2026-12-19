# SeismoTrace

**An earthquake catalog observatory that makes data revisions visible.**

A live map can tell you the latest reported magnitude. It can't tell you
whether the same event was shown differently ten minutes ago. SeismoTrace
separates the **event clock**, the **source revision clock**, and the
**observation clock**, so the latest view and a past view can both be explained.

This is a portfolio engineering project, not a warning, forecast, or emergency
decision system. It reads public data from the [USGS real-time GeoJSON
feeds](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php). The map
uses public-domain [Natural Earth](https://www.naturalearthdata.com/) land geometry.

## Try the investigation

1. **Open the live feed**, rotate the globe or switch to the flat map, filter events, and select a map point. Compare its
   reported event time, last source update, and original USGS event link.
2. **Replay event time** to see the ordering within the current catalog window.
   This is not the same as reconstructing what the feed showed at an earlier time.
3. **Open Event revisions and import a saved catalog.** Loading the same catalog
   again is not a new event revision. The page starts empty and never injects a sample.
4. **Keep a durable local ledger.** Run the Python collector, export an
   observation-time cutoff, and import the JSON into the browser.
   
The hosted explorer refreshes while open and makes no background monitoring
promise. The durable ledger is a separately runnable Python CLI;
it is not running inside the static hosting platform.

## Run locally

No API key or package install. Use Python 3.10+ and a modern browser. From the repository root, serve the static app in `dist/`:

```bash
python -m http.server 8000 --directory dist
```

Open `http://localhost:8000`. Live data needs an internet connection. The revision browser can run offline with a real saved observation file.

### Fetch, audit, and replay actual USGS data

```bash
python -m backend.cli --db seismo.sqlite poll --feed all_day --output live-snapshot.json
python -m backend.cli --db seismo.sqlite audit --feed all_day
python -m backend.cli --db seismo.sqlite export --feed all_day --output current.json
```

Use `--count 0 --every 120` on the collector to continue polling in a foreground
local process, or `--as-of 2026-12-19T15:00:00Z` with a timestamp covered by your
ledger to export an exact earlier observation. End continuous polling with Ctrl+C.

### Reproduce the fixture without network access

```bash
python -m backend.cli sample --output training-replay.json
python -m backend.cli --db training.sqlite seed
python -m backend.cli --db training.sqlite history --feed fixture sample-jp
```

These synthetic examples are for CLI and automated testing only. They are not
shown on the website, and the public revision page rejects training fixtures.
For example, the offline fixture illustrates M4.8 first, then M4.5, then M4.6
for an invented event. See [architecture and failure model](ARCHITECTURE.md)
for retention, stale data, and catalog coverage limitations.

## Acceptance criteria

| Challenge | How to evaluate it |
|---|---|
| Connect to real data | Live mode shows USGS provenance and separate generation/fetch clocks. |
| Don't silently rewrite history | Compare exports before and after a known revision. The earlier export keeps the prior values. |
| Make retrying safe | Re-observe a source revision and check it doesn't create a duplicate version. |
| Handle feed failure honestly | The dashboard either identifies the last successful value as stale or reports that no feed is available. |
| Keep the demo reproducible | Use the bundled fixture and run the automated checks without API credentials. |

The problem framing and testable acceptance criteria were inspired by
[HackerEarth's challenge design guide](https://www.hackerearth.com/blog/crafting-hackathon-problem-statements).
Code and interface built with AI assistance as a portfolio project. No results
are presented as a scientific or production reliability benchmark.

## Related tools and what this adds

The [USGS ComCat developer resources](https://earthquake.usgs.gov/data/software/)
already include an event product timeline, and [ComCat
documentation](https://earthquake.usgs.gov/data/catalog/products.php) explains
official product versioning. SeismoTrace is **not** a first claim or a replacement
for these tools. It focuses on reproducing a *specific consumer's observed
feed snapshots* across events, including retry, outage, and rolling-window
behavior. These are different from the official product history.

[Smart India Hackathon](https://sih.gov.in/) informed the public-interest
problem framing; this is an independent project, not a submission or an
affiliated product.

## Web app: five pages

The React frontend has five pages: Overview, Live earthquakes, Event revisions,
Analyze your data, and Data & methods. Overview fetches recent USGS events once
and lets you inspect their magnitudes; Live earthquakes refreshes periodically
while visible. Event revisions starts empty and accepts real observation files.
Analyze is empty until the visitor enters their data. Nothing entered there
is uploaded, stored, or mixed with USGS results.

The frontend is built with Node.js and Vite. The output is static, so GitHub
Pages runs it without a Node server. The Python/SQLite collector is separate.

```bash
npm --prefix frontend ci
npm --prefix frontend run build
python -m http.server 8000 --directory dist
```

Open `http://localhost:8000/` for the local frontend. Use Node.js 20.19+ in
the 20.x series, or 22.12+.

## Analyze your own data

Open **Analyze your data** to paste numbers like `4.8, 5.2, 4.5`, select
magnitude or depth, and see the count, mean, median, range, and readings chart.
For event records, use **Earthquake CSV** with a `magnitude` header. Optional
columns: `latitude` and `longitude` together, `time` (UTC ISO 8601 with
seconds and `Z`), `depth_km`, and `place`. The app lists skipped rows with
reasons, plots locations on a globe, and offers a time axis when timestamps are
provided. The workspace is limited to 500 records and runs in memory in the
browser. Nothing you enter is uploaded, stored, or treated as official USGS data.

## Run the checks

```bash
python -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

The deterministic suites cover observed-time replay, transaction rollback,
duplicates, stale fallback, validation, local revisions, filters, and CSV
output.

See the [backend guide](backend/ARCHITECTURE.md) for the complete time model,
CLI examples, storage invariants, and limitations.
