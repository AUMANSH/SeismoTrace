import React, {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {Dashboard} from './Dashboard.jsx';
import {Analysis} from './Analysis.jsx';
import {HomePage, MethodPage} from './StoryPages.jsx';
import '../dist/styles.css';
import './site.css';

const links={home:'./index.html',live:'./live.html',replay:'./replay.html',analyze:'./analyze.html',method:'./method.html'};
const pages=[['home','Home'],['live','Live'],['replay','Replay'],['analyze','Analyze'],['method','Method']];
const current=document.body.dataset.page;
const catalog=current==='live'||current==='replay';
function Header() {
  return <header className="topbar site-header">
    <div className="wrap topbar-inner">
      <a href={links.home} className="brand" aria-label="SeismoTrace home">
        <img src="./mark.svg" alt="" width="34" height="34"/><span>Seismo<span className="brand-light">Trace</span></span>
      </a>
      <nav className="site-nav" aria-label="Main navigation">
        {pages.map(([key,label])=><a key={key} href={links[key]} aria-current={key===current?'page':undefined}>{label}</a>)}
      </nav>
      <div className="top-tools">
        {catalog&&<><span className="utc-text" id="utc-clock" aria-label="Current UTC time">--:-- UTC</span>
          <span className="pill" id="source-pill" data-state="loading"><i aria-hidden="true"/><span>{current==='replay'?'Loading sample':'Connecting'}</span></span></>}
        {current==='analyze'&&<span className="site-kicker">Browser only</span>}
      </div>
    </div>
  </header>;
}
function App() {
  useEffect(()=>{
    const file=catalog?'./app.mjs':current==='analyze'?'./personal-ui.mjs':null;
    if(file)void import(/* @vite-ignore */ new URL(file+'?v='+__RUNTIME_VERSION__,document.baseURI).href).catch(()=>{
      const alert=document.getElementById('boot-error'); alert.hidden=false;
    });
  },[]);
  return <>
    <a href="#workspace" className="skip">Skip to workspace</a>
    <Header/>
    <main className={`wrap workspace site-workspace site-${current}`} id="workspace" tabIndex={-1}>
      <p hidden role="alert" id="boot-error" className="boot-error">Interactive controls could not load. Reload this page to try again.</p>
      {current==='home'&&<HomePage links={links}/>}
      {catalog&&<Dashboard replay={current==='replay'} links={links}/>}
      {current==='analyze'&&<Analysis/>}
      {current==='method'&&<MethodPage links={links}/>}
      <footer className="foot site-foot"><p>SeismoTrace · Not an alerting or forecasting tool.</p><div>
        <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" target="_blank" rel="noopener noreferrer">USGS source</a>
        <a href="https://github.com/AUMANSH/SeismoTrace" target="_blank" rel="noopener noreferrer">GitHub</a>
      </div></footer>
    </main>
  </>;
}
createRoot(document.getElementById('root')).render(<App/>);
