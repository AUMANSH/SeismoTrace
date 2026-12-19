import React from "react";
import "./story.css";

function Icon({ name, size = 22 }) {
  const glyphs = {
    live: <><circle cx="12" cy="12" r="9"/><path d="M3 12h4l1.8-3.6L12 16l2.4-5H21"/></>,
    replay: <><path d="M3 11a9 9 0 1 1 2.4 7.2M3 5v6h6"/><path d="M12 7v5l3 2"/></>,
    analyze: <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 15l3-4 3 2 4-5M7 17h10"/></>,
    external: <><path d="M13 5h6v6M19 5l-8 8"/><path d="M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyphs[name]}</svg>;
}

const toolCards = [
  { key: "live", tag: "OFFICIAL USGS DATA", title: "Live Catalog", description: "Explore recent earthquakes on a globe or map. Filter by magnitude or place and open the original USGS record.", link: "Open the live catalog" },
  { key: "replay", tag: "SYNTHETIC WALKTHROUGH", title: "Replay Lab", description: "Compare snapshots to see how an estimate changes when a newer revision arrives. Start with a labeled sample or import your own ledger export.", link: "Try the replay" },
  { key: "analyze", tag: "LOCAL WORKSPACE", title: "Analyze Your Data", description: "Paste magnitude or depth readings, or bring a CSV. Inspect summary statistics, chart trends, and plot events that have coordinates.", link: "Analyze measurements" },
];

const clocks = [
  ["01", "Origin time", "When USGS estimates the event happened. This value can be revised."],
  ["02", "Source update", "When USGS last updated the event record. This can come before an observer receives the change."],
  ["03", "Observation time", "When the browser or local collector received a snapshot. This is the clock that makes replay possible."],
];

function EarthSketch() {
  return (
    <figure className="st-illustration" aria-hidden="true">
      <div className="st-illustration-cap"><span className="st-observe-dot"/> SIGNAL STUDY</div>
      <svg className="st-earth" viewBox="0 0 460 327" fill="none" role="presentation" focusable="false">
        <defs>
          <linearGradient id="st-earth-fill" x1="90" y1="61" x2="374" y2="274" gradientUnits="userSpaceOnUse">
            <stop stopColor="#214b51"/><stop offset="1" stopColor="#0b1f2b"/>
          </linearGradient>
          <clipPath id="st-earth-clip"><circle cx="233" cy="158" r="111"/></clipPath>
        </defs>
        <g stroke="#345361" opacity=".45" strokeWidth="1">
          <path d="M22 34h14m-7-7v14m390-7h14m-7-7v14M22 287h14m-7-7v14m390-7h14m-7-7v14"/>
          <path d="M51 158h365M233 21v267" strokeDasharray="3 6"/>
        </g>
        <circle cx="233" cy="158" r="130" stroke="#376067" strokeDasharray="2 7"/>
        <circle cx="233" cy="158" r="111" fill="url(#st-earth-fill)" stroke="#659795"/>
        <g clipPath="url(#st-earth-clip)" stroke="#497678" strokeWidth="1">
          <ellipse cx="233" cy="158" rx="83" ry="111"/><ellipse cx="233" cy="158" rx="47" ry="111"/>
          <ellipse cx="233" cy="158" rx="111" ry="41"/><ellipse cx="233" cy="158" rx="111" ry="78"/>
          <path d="M122 158h222m-111-111v222"/>
          <path d="M134 200c45-23 57-83 106-99 44-15 85 10 111 29M144 217c43-17 61-33 75-65 23-52 73-48 108-34M204 244c16-13 20-52 50-77 32-26 61-19 93-18" stroke="#7ac5ba" strokeOpacity=".45"/>
        </g>
        <path d="M111 207c-6-2-9-6-11-11-8-21 43-60 116-87s139-34 147-13c2 5 0 11-4 17" stroke="#a2f4d8" strokeOpacity=".6"/>
        <g>
          <circle cx="273" cy="129" r="18" stroke="#88f2d0" strokeOpacity=".32"/>
          <circle cx="273" cy="129" r="8" stroke="#88f2d0" strokeOpacity=".6"/>
          <circle cx="273" cy="129" r="3.5" fill="#b8ffe7"/>
          <circle cx="189" cy="184" r="9" stroke="#bfafff" strokeOpacity=".44"/>
          <circle cx="189" cy="184" r="3" fill="#bfafff"/>
          <circle cx="294" cy="212" r="3" fill="#f2bc7b"/>
        </g>
        <path d="M21 301h65l8-5 8 15 9-25 9 15h67l8-5 11 8 9-4h50l9-3 8 9 10-19 9 14h142"
          stroke="#9bf1d4" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" opacity=".76"/>
      </svg>
      <figcaption><span>CONCEPT ILLUSTRATION</span><span>NOT A LIVE MAP</span></figcaption>
    </figure>
  );
}

function StoryAction({ href, children, primary = false }) {
  return <a href={href} className={"st-action" + (primary ? " st-action-primary" : "")}>
    {children}
  </a>;
}

export function HomePage({ links }) {
  return (
    <div className="st-story st-home">
      <section className="st-hero" aria-labelledby="st-home-title">
        <div className="st-hero-copy">
          <p className="st-kicker">Earthquake catalog observatory</p>
          <h1 id="st-home-title">Earthquakes, <span>in context.</span></h1>
          <p className="st-lead">Explore the latest USGS reports, then see how the same event can look different after a revision.</p>
          <div className="st-actions">
            <StoryAction href={links.live} primary>Explore live data</StoryAction>
            <StoryAction href={links.replay}>Try the replay</StoryAction>
          </div>
          <p className="st-hero-note">For exploration and learning, not emergency decisions.</p>
        </div>
        <EarthSketch/>
      </section>

      <section className="st-tools" aria-labelledby="st-tools-title">
        <header className="st-section-heading">
          <h2 id="st-tools-title">Three ways to explore</h2>
        </header>
        <div className="st-tool-grid">
          {toolCards.map((card) => (
            <a href={links[card.key]} className={"st-tool st-tool-" + card.key} key={card.key}>
              <span className="st-tool-top"><span className="st-tool-icon"><Icon name={card.key}/></span><span className="st-tool-tag">{card.tag}</span></span>
              <h3>{card.title}</h3>
              <p>{card.description}</p>
              <span className="st-card-link">{card.link}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="st-question">
        <div>
          <p className="st-kicker">The question behind the project</p>
          <h2>What did the catalog show when you checked?</h2>
          <p>An earthquake’s origin time, its last reported update, and the moment you received the report are three different things. SeismoTrace keeps them separate.</p>
        </div>
        <StoryAction href={links.method}>See how it works</StoryAction>
      </section>
    </div>
  );
}

export function MethodPage({ links }) {
  return (
    <div className="st-story st-method">
      <header className="st-method-head">
        <p className="st-kicker">Method and limits</p>
        <h1>How SeismoTrace works</h1>
        <p className="st-lead">A catalog update can change an earthquake’s estimated magnitude, depth, or location. To compare reports fairly, you need to know what changed and when you actually saw it.</p>
      </header>

      <section className="st-clock-section" aria-labelledby="st-clocks-title">
        <h2 id="st-clocks-title">Three clocks, three questions</h2>
        <ol className="st-clock-grid">
          {clocks.map(([n, title, desc]) => <li key={n}><span className="st-clock-index">{n}</span><h3>{title}</h3><p>{desc}</p></li>)}
        </ol>
      </section>

      <section className="st-method-grid" aria-label="Live and replay pipelines">
        <article className="st-method-card">
          <p className="st-kicker">01 / Live Catalog</p>
          <h2>Official data, fetched in your browser</h2>
          <p>The live page requests a public USGS GeoJSON summary feed every minute while visible. If a refresh fails, it labels the last successful response as a cached view, or reports that the feed is unavailable.</p>
          <p>The browser can remember recent public event revisions on this device. That is separate from the durable local collector.</p>
          <a className="st-source-link" href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php">USGS GeoJSON feed documentation <Icon name="external" size={15}/></a>
        </article>
        <article className="st-method-card">
          <p className="st-kicker st-kicker-violet">02 / Replay Lab</p>
          <h2>Replay only what was observed</h2>
          <p>Observation-time replay selects the last successful saved snapshot at or before a cutoff. Filtering the current catalog by origin time answers a different question: when the events listed now happened.</p>
          <p>The bundled walkthrough uses invented events. Imported snapshots can show previously captured real data, but they are not live.</p>
        </article>
        <article className="st-method-card">
          <p className="st-kicker st-kicker-gold">03 / Local collector</p>
          <h2>A separate, durable SQLite ledger</h2>
          <p>The Python CLI stores observations, event versions, and which records appeared together in each poll. Seeing an identical version twice does not create a duplicate version. Each successful poll is saved as one transaction.</p>
          <div className="st-command"><code>python -m backend.cli --db seismo.sqlite poll --feed all_day</code></div>
          <p>The hosted site does not run this collector or keep a shared archive. Run it locally and export snapshot JSON to load into Replay Lab.</p>
        </article>
        <article className="st-method-card">
          <p className="st-kicker">04 / Analyze Your Data</p>
          <h2>Your measurements stay local</h2>
          <p>Numbers and CSV are processed in browser memory. They are not uploaded, added to the USGS catalog, or retained as a shared dataset.</p>
          <p>Readings produce descriptive summaries. CSV events can add coordinates and UTC timestamps for mapping and timelines.</p>
        </article>
      </section>

      <section className="st-question st-limits">
        <div>
          <p className="st-kicker">Know the boundary</p>
          <h2>This is not an alert or forecast.</h2>
          <p>Feed windows and coverage are limited. SeismoTrace cannot recover revisions that were never captured. A record leaving a rolling feed does not mean USGS withdrew it.</p>
        </div>
        <StoryAction href={links.replay}>See a revision in replay</StoryAction>
      </section>
    </div>
  );
}
