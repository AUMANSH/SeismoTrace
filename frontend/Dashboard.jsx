import React from 'react';

export function Dashboard({replay,links}) {
  return <div id="catalog-workspace">
    <section className="intro" aria-labelledby="page-title">
      <div>
        <p className="eyebrow"><span className="eyeline"></span> {replay ? 'OBSERVATION REPLAY' : 'LIVE OBSERVATORY'}</p>
        <h1 id="page-title">{replay ? 'Replay earthquake catalog changes.' : 'Explore recent earthquakes.'}</h1>
        <p className="lead">{replay ? 'Step through catalog observations to see what changed. The built-in example is synthetic.' : 'Find recent USGS events by place, magnitude, or time, then select one on the globe to inspect its source.'}</p>
      </div>
      <div className="source-times">
        <div><span>Feed generated</span><time id="generated">—</time></div>
        <div><span id="observed-label">Checked by browser</span><time id="observed">—</time></div>
      </div>
    </section>

    <section className="panel filter-panel" aria-label="Filter earthquake catalog">
      <div className="control"><label htmlFor="feed">Feed window</label><select id="feed">
        <option value="all_day">Past day · all events</option>
        <option value="all_hour">Past hour · all events</option>
        <option value="2.5_week">Past week · M2.5+</option>
        <option value="4.5_month">Past 30 days · M4.5+</option>
      </select></div>
      <div className="control"><label htmlFor="region">Map region</label><select id="region">
        <option value="world">Global view</option>
        <option value="northAmerica">North America</option>
        <option value="southAmerica">South America</option>
        <option value="europeAfrica">Europe &amp; Africa</option>
        <option value="asiaPacific">Asia–Pacific</option>
      </select></div>
      <div className="control"><label htmlFor="minimum">Minimum magnitude</label><select id="minimum">
        <option value="">Any magnitude</option><option value="2.5">M2.5+</option><option value="4">M4.0+</option><option value="5">M5.0+</option><option value="6">M6.0+</option>
      </select></div>
      <div className="control search-control"><label htmlFor="query">Find a place or event ID</label><input id="query" type="search" maxLength="100" placeholder="e.g. Alaska" spellCheck="false" /></div>
      <button className="button refresh" type="button" id="refresh"><span aria-hidden="true">↻</span> Refresh</button>
    </section>
    <div className="status-line" role="status" aria-live="polite"><p id="feed-note">{replay?'Loading the synthetic replay…':'Requesting the public USGS catalog…'}</p><div className="mode-actions">
      <button type="button" id="demo-toggle" className="text-button" hidden={!replay}>Reload sample</button>
      <a href={links.replay} className="text-button" hidden={replay}>Open replay</a>
      <label className="button import" htmlFor="replay-file" hidden={!replay}>Import snapshot</label>
      <input className="sr file-picker" type="file" id="replay-file" hidden={!replay} accept=".json,application/json" />
    </div></div>

    <section className="panel replay-controls" id="replay-controls" aria-label="Catalog observation snapshots" hidden>
      <div><p className="section-tag">CATALOG OBSERVATION</p><p className="replay-note" id="replay-caption">Choose an observation to inspect catalog changes.</p></div>
      <div className="control"><label htmlFor="replay-step">Observation UTC</label><select id="replay-step"></select></div>
    </section>

    <section className="grid-stats" aria-label="Current selection statistics">
      <article className="panel stat"><span className="metric-kicker">VISIBLE EVENTS <span aria-hidden="true">◇</span></span><strong id="stat-count">—</strong><small id="stat-count-note">Within the current filters</small></article>
      <article className="panel stat"><span className="metric-kicker">MAX MAGNITUDE <span aria-hidden="true">◎</span></span><strong id="stat-max">—</strong><small id="stat-max-note">Largest visible magnitude</small></article>
      <article className="panel stat"><span className="metric-kicker">MEDIAN DEPTH <span aria-hidden="true">⇣</span></span><strong id="stat-depth">—</strong><small id="stat-depth-note">Visible events with known depth</small></article>
      <article className="panel stat"><span className="metric-kicker">REVISIONS SEEN <span aria-hidden="true">↺</span></span><strong id="stat-revisions">—</strong><small id="stat-revision-note">Observed in this browser only</small></article>
    </section>

    <div className="grid-main">
      <section className="panel map-panel" aria-labelledby="map-title">
        <div className="panel-head">
          <div><p className="section-tag">01 / GEOGRAPHY</p><h2 id="map-title">Event map</h2></div>
          <div className="map-tools"><span className="muted" id="map-range">Global view</span>
            <div className="projection-switch" role="group" aria-label="Map projection">
              <button type="button" id="globe-mode" aria-pressed="true">Globe</button>
              <button type="button" id="map-mode" aria-pressed="false">Flat map</button>
            </div>
          </div>
        </div>
        <div className="map-viewport" id="map-viewport" data-projection="globe">
          <canvas id="globe-surface" aria-hidden="true"></canvas>
          <svg id="quake-map" viewBox="0 0 1000 500" role="group" tabIndex="0" aria-describedby="map-instructions" aria-label="Interactive earthquake map">
            <title>Earthquake event map</title>
            <image id="flat-land" href="land.svg" width="1000" height="500" hidden></image>
            <g id="graticule" aria-hidden="true" hidden></g>
            <g id="markers" aria-hidden="true"></g>
          </svg>
          <p className="map-overlay" id="map-overlay" hidden></p>
        </div>
        <p id="map-instructions" className="map-tip">Drag or use arrow keys to rotate. Select an event in the ledger to center it.</p>
        <div className="map-foot">
          <div className="legend" aria-label="Magnitude legend">
            <span><i className="legend-dot weak"></i> Below M2.5</span><span><i className="legend-dot med"></i> M2.5–4.4</span><span><i className="legend-dot strong"></i> M4.5+</span><span><i className="legend-dot unknown"></i> Unknown</span>
          </div>
          <span className="attribution">Made with <a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noopener noreferrer">Natural Earth</a></span>
        </div>
      </section>

      <aside className="panel inspector" aria-labelledby="inspector-title">
        <div className="panel-head"><div><p className="section-tag">02 / EVIDENCE</p><h2 id="inspector-title" tabIndex="-1">Event inspector</h2></div><button id="clear-event" className="text-button" type="button" hidden>Deselect</button></div>
        <p id="selection-announce" className="sr" role="status"></p>
        <div id="event-detail" className="event-detail">
          <p className="detail-empty">Select a map marker or an event from the ledger to inspect its catalog record.</p>
        </div>
      </aside>
    </div>

    <section className="panel timeline" aria-labelledby="timeline-title">
      <div className="panel-head">
        <div><p className="section-tag">03 / EVENT TIME</p><h2 id="timeline-title">Event timeline</h2></div>
        <span id="timeline-count" className="muted">No events yet</span>
      </div>
      <svg id="histogram" viewBox="0 0 760 75" preserveAspectRatio="none" role="img" aria-label="Histogram of event origin times"></svg>
      <div className="time-labels"><span id="timeline-start">—</span><span id="timeline-end">—</span></div>
      <div className="play-row">
        <button id="play" className="button" type="button" disabled><span aria-hidden="true">▶</span> Replay</button>
        <label htmlFor="scrub" className="sr">Replay cutoff</label><input id="scrub" type="range" min="0" max="100" defaultValue="100" disabled />
        <button id="jump-latest" className="text-button" type="button" disabled>Jump to latest</button>
      </div>
      <p id="cutoff" className="muted">Showing the full feed window.</p>
    </section>

    <section className="panel ledger" aria-labelledby="ledger-title">
      <div className="panel-head ledger-head">
        <div><p className="section-tag">04 / CATALOG</p><h2 id="ledger-title">Event ledger</h2></div>
        <div className="ledger-controls">
          <label htmlFor="sort" className="sr">Sort events</label>
          <select id="sort"><option value="recent">Newest first</option><option value="magnitude">Magnitude ↓</option><option value="depth">Depth ↑</option></select>
          <button className="button primary" id="export" type="button" disabled><span aria-hidden="true">↓</span> Export CSV</button>
        </div>
      </div>
      <p id="ledger-summary" className="muted ledger-summary">No events loaded.</p>
      <div className="table-scroll" tabIndex="0" role="region" aria-label="Event ledger, scroll horizontally on small screens">
        <table>
          <thead><tr><th scope="col">Location</th><th scope="col">Origin time · UTC</th><th scope="col">Magnitude</th><th scope="col">Depth</th><th scope="col">Observed revisions</th></tr></thead>
          <tbody id="event-rows"></tbody>
        </table>
      </div>
      <div className="pager" id="pager" hidden>
        <button id="previous" className="button" type="button">Previous</button><span id="page-number" className="muted"></span><button id="next" className="button" type="button">Next</button>
      </div>
    </section>
  </div>;
}
