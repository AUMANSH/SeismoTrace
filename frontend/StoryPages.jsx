import React, {useEffect,useState} from "react";
import {feedUrl,normalizeGeoJson} from "../dist/model.mjs";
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
  { key: "live", tag: "OFFICIAL USGS DATA", title: "Live earthquakes", description: "Explore recent earthquakes on a globe or map. Filter by magnitude or place and open the original USGS record.", link: "Open the live catalog" },
  { key: "replay", tag: "IMPORTED OBSERVATIONS", title: "Event revisions", description: "Compare snapshots to see how an estimate changes when a newer revision arrives. Import snapshots captured by the local collector.", link: "Open event revisions" },
  { key: "analyze", tag: "LOCAL WORKSPACE", title: "Analyze your data", description: "Paste magnitude or depth readings, or bring a CSV. Inspect summary statistics, chart trends, and plot events that have coordinates.", link: "Analyze measurements" },
];

const clocks = [
  ["Origin time", "When USGS estimates the event happened. This value can be revised."],
  ["Source update", "When USGS last updated the event record. This can come before an observer receives the change."],
  ["Observation time", "When the browser or local collector received a snapshot. This is the clock that makes replay possible."],
];

function LiveMagnitudeFigure({live}) {
  const [result,setResult]=useState({state:"loading",rows:[]});
  const [active,select]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let disposed=false;
    const timer=setTimeout(()=>controller.abort(),12000);
    (async()=>{
      try {
        const response=await fetch(feedUrl("all_day"),{signal:controller.signal,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
        if(!response.ok)throw new Error("USGS unavailable");
        const snapshot=normalizeGeoJson(await response.json());
        const rows=snapshot.events.filter(e=>e.mag!==null).sort((a,b)=>b.time-a.time).slice(0,5).reverse();
        if(!disposed){select(Math.max(0,rows.length-1));setResult({state:rows.length?"ready":"empty",rows});}
      } catch {
        if(!disposed)setResult({state:"unavailable",rows:[]});
      } finally {clearTimeout(timer);}
    })();
    return ()=>{disposed=true;clearTimeout(timer);controller.abort();};
  },[]);
  const {rows,state}=result;
  const item=rows[active];
  const lo=Math.floor(Math.min(...rows.map(e=>e.mag)));
  const hi=Math.max(lo+1,Math.ceil(Math.max(...rows.map(e=>e.mag))));
  const x=i=>rows.length===1?192:50+i*(295/(rows.length-1));
  const y=m=>101-(m-lo)/(hi-lo)*80;
  const fmt=t=>new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZone:"UTC"}).format(t);
  return <figure className="revision-figure" aria-labelledby="revision-title">
    <figcaption>
      <div><p className="context-note">USGS · Past 24 hours</p><h2 id="revision-title">Latest measured earthquakes</h2></div>
    </figcaption>
    {item ? <>
      <div className="revision-reading" role="status">
        <strong>M{item.mag.toFixed(1)}</strong>
        <span>{item.place}<small>{new Date(item.time).toISOString().slice(0,10)} · {fmt(item.time)} UTC</small></span>
      </div>
      <svg className="revision-plot" viewBox="0 0 368 120" role="img" aria-label="Magnitudes of recent USGS events in chronological order, not scaled by time. Select a reading below.">
        {[hi,(hi+lo)/2,lo].map(n=><g key={n}><text x="8" y={y(n)+4}>{n}</text><line x1="47" x2="351" y1={y(n)} y2={y(n)} className="revision-grid"/></g>)}
        <line x1={x(active)} x2={x(active)} y1="12" y2="110" className="revision-guide"/>
        <polyline points={rows.map((e,i)=>`${x(i)},${y(e.mag)}`).join(" ")} className="revision-line"/>
        {rows.map((e,i)=><circle key={e.id} cx={x(i)} cy={y(e.mag)} r={i===active?6:3.5} className={i===active?"revision-point selected":"revision-point"}/>)}
      </svg>
      <div className="observation-picks" role="group" aria-label="Inspect a recent USGS earthquake">
        {rows.map((e,i)=><button type="button" key={e.id} onClick={()=>select(i)} aria-pressed={active===i} aria-label={`Event ${i+1}: M${e.mag.toFixed(1)}, ${e.place}`}>M{e.mag.toFixed(1)}</button>)}
      </div>
    </>:<p className="revision-empty" role="status">{state==="loading"?"Loading recent earthquakes…":state==="empty"?"No measured earthquakes returned in this feed.":"USGS is unavailable right now. No substitute data is shown."}</p>}
    <a className="revision-link" href={item?.url||live}>{item?.url?"View this event at USGS":"Open the live catalog"}</a>
  </figure>;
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
          <h1 id="st-home-title">Earthquakes in context</h1>
          <p className="st-lead">Explore the latest USGS reports, then see how the same event can look different after a revision.</p>
          <div className="st-actions">
            <StoryAction href={links.live} primary>Explore live data</StoryAction>
            <StoryAction href={links.replay}>See how revisions work</StoryAction>
          </div>
          <p className="st-hero-note">For exploration and learning, not emergency decisions.</p>
        </div>
        <LiveMagnitudeFigure live={links.live}/>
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
          {clocks.map(([title, desc]) => <li key={title}><h3>{title}</h3><p>{desc}</p></li>)}
        </ol>
      </section>

      <section className="st-method-grid" aria-label="Live and replay pipelines">
        <article className="st-method-card">
          <p className="st-kicker">Live earthquakes</p>
          <h2>Official data, fetched in your browser</h2>
          <p>The live page requests a public USGS GeoJSON summary feed every minute while visible. If a refresh fails, it labels the last successful response as a cached view, or reports that the feed is unavailable.</p>
          <p>The browser can remember recent public event revisions on this device. That is separate from the durable local collector.</p>
          <a className="st-source-link" href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php">USGS GeoJSON feed documentation <Icon name="external" size={15}/></a>
        </article>
        <article className="st-method-card">
          <p className="st-kicker st-kicker-violet">Event revisions</p>
          <h2>Replay only what was observed</h2>
          <p>Observation-time replay selects the last successful saved snapshot at or before a cutoff. Filtering the current catalog by origin time answers a different question: when the events listed now happened.</p>
          <p>Event revisions starts blank. Imported snapshots show previously captured official catalog observations, not the current feed.</p>
        </article>
        <article className="st-method-card">
          <p className="st-kicker st-kicker-gold">Local collector</p>
          <h2>A separate, durable SQLite ledger</h2>
          <p>The Python CLI stores observations, event versions, and which records appeared together in each poll. Seeing an identical version twice does not create a duplicate version. Each successful poll is saved as one transaction.</p>
          <div className="st-command"><code>python -m backend.cli --db seismo.sqlite poll --feed all_day</code></div>
          <p>The hosted site does not run this collector or keep a shared archive. Run it locally and export snapshot JSON to load into Event revisions.</p>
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
