import React, {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {Dashboard} from './Dashboard.jsx';
import {Analysis} from './Analysis.jsx';
import {HomePage, MethodPage} from './StoryPages.jsx';
import '../dist/styles.css';
import './site.css';

const pageFiles={home:'index',live:'live',replay:'replay',analyze:'analyze',method:'method'};
const links=Object.fromEntries(Object.entries(pageFiles).map(([page,file])=>
  [page,`./${file}.html?v=${__RELEASE_VERSION__}`]));
const loadCatalog=()=>import('../dist/app.mjs');
const loadAnalysis=()=>import('../dist/personal-ui.mjs');
const pages=[['home','Overview'],['live','Live earthquakes'],['replay','Event revisions'],['analyze','Analyze your data'],['method','Data & methods']];
const current=document.body.dataset.page;
const catalog=current==='live'||current==='replay';
function Header() {
  return <header className="topbar site-header">
    <div className="wrap topbar-inner">
      <a href={links.home} className="brand" aria-label="SeismoTrace home">
        <img src="./mark.svg" alt="" width="34" height="34"/><span>SeismoTrace</span>
      </a>
      <nav className="site-nav" aria-label="Main navigation">
        {pages.map(([key,label])=><a key={key} href={links[key]} aria-current={key===current?'page':undefined}>{label}</a>)}
      </nav>
      <div className="top-tools">
        {catalog&&<><span className="utc-text" id="utc-clock" aria-label="Current UTC time">--:-- UTC</span>
          <span className="source-state" id="source-pill" data-state="loading"><span>{current==='replay'?'No file loaded':'Connecting'}</span></span></>}
      </div>
    </div>
  </header>;
}
function App() {
  useEffect(()=>{
    const load=catalog?loadCatalog:current==='analyze'?loadAnalysis:null;
    if(load)void load().catch(()=>{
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
