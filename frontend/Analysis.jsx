import React from 'react';

export function Analysis() {
  return <section id="personal-workspace" aria-labelledby="personal-title">
      <div className="intro">
        <div>

          <h1 id="personal-title">Analyze your readings.</h1>
          <p className="lead">Paste a few numbers or use a CSV to chart earthquake measurements and map their locations.</p>
          <p className="context-note">Personal readings stay in this browser and are not part of the USGS catalog.</p>
        </div>
      </div>
      <form id="personal-form" className="panel personal-form">
        <div className="personal-options">
          <div className="control"><label htmlFor="personal-format">Input format</label><select id="personal-format">
            <option value="numbers">Just numbers</option><option value="csv">Earthquake CSV</option>
          </select></div>
          <div className="control" id="personal-metric-control"><label htmlFor="personal-metric">Measure</label><select id="personal-metric">
            <option value="magnitude">Magnitude</option><option value="depth">Depth (km)</option>
          </select></div>
        </div>
        <div className="control"><label htmlFor="personal-input">Your readings</label>
          <textarea id="personal-input" rows="5" maxLength="64000" autoComplete="off" spellCheck="false" aria-describedby="personal-hint"></textarea>
          <p className="muted" id="personal-hint">Separate numbers with commas, spaces, or new lines. Up to 500 values.</p>
        </div>
        <div className="personal-actions">
          <button type="submit" className="button primary">Analyze readings</button>
          <button type="button" className="text-button" id="personal-clear">Clear</button>
        </div>
      </form>
      <p id="personal-status" className="muted personal-status" role="status" aria-live="polite"></p>
      <div className="panel personal-warnings" id="personal-warnings" hidden>
        <h2>Readings not included</h2><ul id="personal-issues"></ul>
      </div>
      <div id="personal-output" hidden>
        <section className="grid-stats personal-stats" aria-label="Summary of accepted readings" id="personal-stats"></section>
        <section className="panel personal-section" aria-labelledby="personal-chart-title">
          <div className="panel-head">
            <div><p className="section-tag">READING SERIES</p><h2 id="personal-chart-title">Readings chart</h2></div>
            <div className="control" id="personal-axis-control" hidden><label htmlFor="personal-axis">Horizontal axis</label><select id="personal-axis"><option value="order">Input order</option><option value="time">Event time (UTC)</option></select></div>
          </div>
          <div className="personal-chart-wrap"><svg id="personal-chart" viewBox="0 0 600 220" role="img" aria-label="Readings chart"></svg></div>
          <p className="muted personal-chart-note" id="personal-chart-note"></p>
          <div className="chart-inspect" id="chart-inspect" hidden>
            <label htmlFor="chart-reading">Inspect a reading</label>
            <input id="chart-reading" type="range" min="1" max="1" defaultValue="1" aria-describedby="chart-reading-detail"/>
            <output id="chart-reading-detail" htmlFor="chart-reading"></output>
          </div>
        </section>
        <section className="panel personal-section" id="personal-map-panel" aria-labelledby="personal-map-title" hidden>
          <div className="panel-head">
            <div><p className="section-tag">USER-PROVIDED LOCATIONS</p><h2 id="personal-map-title">Readings globe</h2></div>
            <div className="control"><label htmlFor="personal-location">Center on a reading</label><select id="personal-location"></select></div>
          </div>
          <div className="map-viewport personal-globe" data-projection="globe">
            <canvas id="personal-surface" aria-hidden="true"></canvas>
            <svg id="personal-map" viewBox="0 0 1000 500" role="img" aria-label="Globe displaying user-provided locations"></svg>
          </div>
          <div className="personal-map-footer">
            <p className="muted" id="personal-map-note"></p>
            <div className="personal-actions" role="group" aria-label="Rotate globe">
              <button type="button" className="button" data-rotate="-30" aria-label="Rotate west">West</button>
              <button type="button" className="button" data-rotate="30" aria-label="Rotate east">East</button>
            </div>
          </div>
        </section>
        <section className="panel personal-section" aria-labelledby="personal-preview-title">
          <div className="panel-head"><div><p className="section-tag">ACCEPTED INPUT</p><h2 id="personal-preview-title">Readings table</h2></div></div>
          <div className="table-scroll personal-table" tabIndex="0" role="region" aria-label="Accepted readings, scroll for all rows and columns">
            <table><thead><tr id="personal-head"></tr></thead><tbody id="personal-rows"></tbody></table>
          </div>
        </section>
      </div>
    </section>;
}
