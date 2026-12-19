import {
  FEEDS,REGIONS,feedUrl,normalizeGeoJson,parseReplay,observe,restoreHistory,persistHistory,
  filterEvents,project,frameRegion,orthographic,wrapLongitude,timelineBounds,bucketTimes,statistics,sortEvents,csvExport,
} from './model.mjs';
import {createGlobe} from './globe.mjs';

const $=id=>document.getElementById(id);
const svgNS='http://www.w3.org/2000/svg';
const pageSize=12;
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const count=new Intl.NumberFormat('en-US');
const stamp=n=>Number.isFinite(n)?fmt.format(n).replace(',','')+' UTC':'—';
const exact=n=>Number.isFinite(n)?new Date(n).toISOString().replace('T',' ').replace(/\.\d{3}Z$/,' UTC'):'—';
const shortNumber=n=>Number.isFinite(n)?n.toFixed(1):'—';
const str=n=>count.format(n);
const globe=createGlobe($('globe-surface'));
const camera={mode:'globe',lon:-115,lat:25,gesture:null,blockClick:false,nextFrame:false};
const regionCenters={world:[-115,25],northAmerica:[-117,43],southAmerica:[-62,-25],europeAfrica:[18,20],asiaPacific:[122,21]};

const storage={getItem:key=>window.localStorage.getItem(key),setItem:(key,v)=>window.localStorage.setItem(key,v)};
let history=restoreHistory(storage);
let storageUsable=true;

const state={
  mode:'live', feed:$('feed').value, liveCache:new Map(), snapshot:null, replay:null, selected:null,
  cursor:100, page:1, request:0, controller:null, replayRequest:0, playTimer:null,
};
const tag=(type,text,cls)=>{
  const e=document.createElement(type); if(text!==undefined)e.textContent=text; if(cls)e.className=cls; return e;
};
const svg=(type, attrs={})=>{
  const e=document.createElementNS(svgNS,type);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
  return e;
};
function setTime(id, n) {
  const t=$(id);
  t.textContent=stamp(n);
  if (Number.isFinite(n)){t.dateTime=new Date(n).toISOString();t.title=exact(n);}
  else {t.removeAttribute('datetime');t.removeAttribute('title');}
}
function setStatus(type,label,note) {
  $('source-pill').dataset.state=type;
  $('source-pill').lastElementChild.textContent=label;
  $('feed-note').textContent=note;
}
function showLiveStatus(snapshot, error=false) {
  if (!snapshot) {
    setStatus(error?'error':'loading',error?'Feed unavailable':'Connecting',
      error?'Could not reach the USGS feed. Retry or open the synthetic replay.':'Requesting the public USGS catalog…');
    return;
  }
  const age=Math.max(0,Date.now()-snapshot.generated);
  const old=age>5*60*1000;
  if (error) setStatus('degraded','Cached view','Refresh failed. Showing the last successful response for this feed.');
  else if (old) setStatus('degraded','Feed delayed','USGS supplied an older catalog. Displaying its recorded generation time.');
  else setStatus('live','Live USGS','USGS GeoJSON · Refreshes every minute while this page is visible.');
  if (snapshot.skipped) $('feed-note').append(` ${snapshot.skipped} malformed record(s) skipped.`);
}
function showReplayStatus() {
  const synthetic=state.snapshot.mode==='fixture';
  setStatus('archived',synthetic?'Synthetic replay':'Archived snapshot',
    synthetic?'Fictional catalog records for testing. No live data is shown.':'Imported catalog history. This view does not make live requests.');
}
function switchMode(mode) {
  state.mode=mode; state.selected=null; state.cursor=100; state.page=1; stopPlay();
  $('replay-controls').hidden=mode==='live';
  $('feed').disabled=mode!=='live';
  $('refresh').disabled=mode!=='live';
  $('demo-toggle').textContent=mode==='live'?'Open replay example':'Return to live feed';
}
async function fetchLive() {
  if(state.mode!=='live'||$('catalog-workspace').hidden) return;
  const key=state.feed;
  state.controller?.abort();
  const controller=new AbortController();
  state.controller=controller;
  const request=++state.request;
  const previous=state.liveCache.get(key);
  if (state.snapshot?.feed!==key || !state.snapshot) {
    state.snapshot=previous??null;
    showLiveStatus(state.snapshot); render();
  }
  const timeout=setTimeout(()=>controller.abort(),12_000);
  $('refresh').setAttribute('aria-busy','true');
  try {
    const response=await fetch(feedUrl(key),{ signal:controller.signal, credentials:'omit',cache:'no-store',
      redirect:'error',referrerPolicy:'no-referrer' });
    if(!response.ok) throw new Error('Feed returned an error.');
    const payload=normalizeGeoJson(await response.json());
    if (request!==state.request || state.mode!=='live') return;
    if (previous && payload.generated<previous.generated) throw new Error('Older payload than last successful feed.');
    const observed=Date.now();
    const next=observe(payload.events,history,observed);
    history=next.history;
    storageUsable=persistHistory(storage,history);
    state.snapshot={...payload,observed,events:next.events,mode:'live',feed:key,asOf:payload.generated};
    state.liveCache.set(key,state.snapshot);
    showLiveStatus(state.snapshot);
    render();
  } catch {
    if (request!==state.request||state.mode!=='live')return;
    state.snapshot=previous??null;
    showLiveStatus(state.snapshot,true);
    render();
  } finally {
    clearTimeout(timeout);
    if(request===state.request)$('refresh').removeAttribute('aria-busy');
    if(state.controller===controller)state.controller=null;
  }
}
function loadReplay(snapshots, label) {
  state.controller?.abort();state.request++;$('refresh').removeAttribute('aria-busy');
  switchMode('archive');
  state.replay=snapshots;
  $('replay-step').replaceChildren(...snapshots.map((s,i)=>{
    const option=tag('option',`${i+1} / ${snapshots.length} · ${stamp(s.observed)}`);
    option.value=String(i); return option;
  }));
  $('replay-step').value='0';
  $('replay-caption').textContent=`${label}. Step through observations to inspect catalog revisions.`;
  setObservation(0);
}
function setObservation(index) {
  const snapshots=state.replay;
  if (!snapshots||!snapshots[index]) return;
  stopPlay();
  state.snapshot=snapshots[index];
  state.cursor=100;state.page=1;
  showReplayStatus();render();
}
async function toggleReplay() {
  const generation=++state.replayRequest;
  if(state.mode==='archive'){
    switchMode('live');
    state.snapshot=state.liveCache.get(state.feed)??null;
    showLiveStatus(state.snapshot);render();void fetchLive();return;
  }
  try {
    const data=await fetch('replay.json',{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!data.ok)throw new Error('Sample missing');
    const dataModel=parseReplay(await data.json());
    if(generation===state.replayRequest)loadReplay(dataModel,'Bundled pipeline example');
  } catch {
    if(generation===state.replayRequest)$('feed-note').textContent='Could not load the example. You can retry or import a snapshot.';
  }
}
async function importReplay(file) {
  if(!file)return;
  const generation=++state.replayRequest;
  try {
    if(file.size>8*1024*1024)throw new Error('Snapshot must be 8 MB or less.');
    const data=parseReplay(JSON.parse(await file.text()));
    if(generation===state.replayRequest)loadReplay(data,'Imported snapshot file');
  } catch (error) {
    if(generation===state.replayRequest)$('feed-note').textContent=error instanceof SyntaxError
      ? 'Could not read the file. Choose a valid SeismoTrace JSON snapshot.'
      : `Import not loaded: ${error.message}`;
  } finally {
    $('replay-file').value='';
  }
}

function renderGraticule() {
  const layer=$('graticule');
  for(let lon=-150;lon<=150;lon+=30){
    const [x]=project(lon,0);
    layer.append(svg('path',{d:`M${x} 0V500`}));
  }
  for(let lat=-60;lat<=60;lat+=30){
    const [,y]=project(0,lat);
    layer.append(svg('path',{d:`M0 ${y}H1000`}));
  }
}

function pointStyle(mag) {
  if(mag===null)return 'unknown';
  return mag>=4.5?'strong':mag>=2.5?'med':'weak';
}
function renderMap(events){
  const key=$('region').value;
  $('map-range').textContent=REGIONS[key].label;
  const useGlobe=camera.mode==='globe';
  const frame=useGlobe?[0,0,1000,500]:frameRegion(key);
  $('quake-map').setAttribute('viewBox',frame.join(' '));
  if(useGlobe)globe(camera.lon,camera.lat);
  const overlay=$('map-overlay');
  const projected=new Map(events.map(e=>[e.id,useGlobe?orthographic(e.lon,e.lat,camera.lon,camera.lat):
    {x:project(e.lon,e.lat)[0],y:project(e.lon,e.lat)[1],depth:1}]).filter(([,projection])=>projection));
  overlay.hidden=projected.size>0;
  overlay.textContent=events.length?'No points on this side. Rotate the globe or select a row.'
    :state.snapshot?'No events in this view.':'No catalog to display yet.';
  const layer=$('markers');
  const out=document.createDocumentFragment();
  const scale=Math.max(frame[2]/1000,frame[3]/500);
  const sorted=events.filter(e=>e.id!==state.selected).sort((a,b)=>(a.mag??-99)-(b.mag??-99));
  const picked=events.find(e=>e.id===state.selected);
  if(picked)sorted.push(picked);
  for(const e of sorted){
    const position=projected.get(e.id);
    if(!position)continue;
    const {x,y,depth}=position;
    const r=(e.mag===null?3.2:Math.max(2.6,Math.min(11,3+1.08*e.mag)))*scale*(useGlobe?.73+depth*.27:1);
    const dot=svg('circle',{cx:x,cy:y,r,class:`point ${pointStyle(e.mag)}`,opacity:useGlobe?.66+depth*.34:1});
    const target=svg('circle',{cx:x,cy:y,r:Math.max(r+3*scale,8*scale),class:'hit','data-id':e.id});
    const title=svg('title');
    title.textContent=`${e.place} · ${e.mag===null?'magnitude not available':'M'+shortNumber(e.mag)}`;
    target.append(title);
    if(e.id===state.selected)out.append(svg('circle',{cx:x,cy:y,r:r+4.7*scale,class:'selected-ring'}));
    out.append(dot,target);
  }
  layer.replaceChildren(out);
}
function makeTime(n) {
  const t=tag('time',stamp(n));
  if(Number.isFinite(n)){t.dateTime=new Date(n).toISOString();t.title=exact(n);}
  return t;
}
function renderInspector(picked) {
  $('clear-event').hidden=!picked;
  const target=$('event-detail');
  if(!picked){
    target.replaceChildren(tag('p','Select a map marker or an event from the ledger to inspect its catalog record.','detail-empty'));return;
  }
  const list=tag('dl',undefined,'detail-grid');
  function detail(name,value,full=false) {
    const row=tag('div',undefined,full?'full':'');
    const text=tag('dd');
    if(value instanceof Node)text.append(value);else text.textContent=value;
    row.append(tag('dt',name),text);list.append(row);
  }
  detail('Magnitude',picked.mag===null?'Not reported':`M${shortNumber(picked.mag)}${picked.magType?' · '+picked.magType:''}`);
  detail('Depth',picked.depth===null?'Not reported':`${shortNumber(picked.depth)} km`);
  detail('Coordinates',`${picked.lat.toFixed(3)}, ${picked.lon.toFixed(3)}`,true);
  detail('Event origin',makeTime(picked.time));
  detail('Catalog updated',makeTime(picked.updated));
  detail('First observed',makeTime(picked.firstSeen));
  detail(state.mode==='live'?'Browser revisions':'Snapshot revisions',str(picked.revisions||0));
  if(picked.revisions>0&&Number.isFinite(picked.lastChange))
    detail('Latest revision observed',makeTime(picked.lastChange),true);
  const children=[tag('h3',picked.place,'event-title'),tag('p',
    [picked.id,picked.eventType,picked.status].filter(Boolean).join(' · '),'subline'),list];
  if(picked.url){
    const a=tag('a','Open USGS event ↗','event-source');
    a.href=picked.url;a.target='_blank';a.rel='noopener noreferrer';children.push(a);
  }
  target.replaceChildren(...children);
}
function visibleSet(){
  const source=state.snapshot;
  if(!source)return {base:[],visible:[],start:null,end:null,limit:null};
  const base=filterEvents(source.events,{region:$('region').value,min:$('minimum').value,query:$('query').value});
  const reference=(source.generated??source.asOf??source.observed);
  let {start,end}=timelineBounds(reference,source.feed);
  // A snapshot can contain entries just outside the nominal rolling window.
  for(const e of base){start=Math.min(start,e.time);end=Math.max(end,e.time);}
  const limit=start+(end-start)*state.cursor/100;
  const visible=state.cursor===100?base:base.filter(e=>e.time<=limit);
  return {base,visible,start,end,limit};
}
function renderTimeline({base,visible,start,end,limit}){
  const h=$('histogram');
  const active=base.length>0;
  const bins=base.length?bucketTimes(base,start,end):[];
  const peak=Math.max(1,...bins);
  const out=document.createDocumentFragment();
  for(let i=0;i<bins.length;i++){
    const height=bins[i]/peak*70;
    out.append(svg('rect',{x:i*20+1,y:75-height,width:17,height,rx:2,class:i/bins.length>state.cursor/100?'after':'before'}));
  }
  if(active&&state.cursor<100)out.append(svg('line',{x1:state.cursor*7.6,x2:state.cursor*7.6,y1:0,y2:75}));
  h.setAttribute('aria-label',`Origin-time histogram. ${str(visible.length)} of ${str(base.length)} matching events through the current cutoff.`);
  h.replaceChildren(out);
  $('timeline-start').textContent=stamp(start);
  $('timeline-end').textContent=stamp(end);
  $('timeline-count').textContent=`${str(visible.length)} of ${str(base.length)} matching`;
  $('scrub').value=state.cursor;$('scrub').disabled=!active;
  $('scrub').setAttribute('aria-valuetext',state.cursor===100?'Full feed window':stamp(limit));
  $('play').disabled=!active;$('jump-latest').disabled=!active||state.cursor===100;
  $('cutoff').textContent=state.cursor===100?'Showing the full feed window. Replay uses catalog origin time.'
    :`Showing origins through ${stamp(limit)}. This is not an earlier catalog snapshot.`;
}
function renderLedger(events) {
  const focused = document.activeElement?.classList.contains('event-button') ? document.activeElement.dataset.id : null;
  const ordered=sortEvents(events,$('sort').value);
  const pages=Math.max(1,Math.ceil(ordered.length/pageSize));
  state.page=Math.min(state.page,pages);
  const offset=(state.page-1)*pageSize;
  const subset=ordered.slice(offset,offset+pageSize);
  const body=$('event-rows');
  const visibleRows=subset.map(e=>{
    const tr=tag('tr',undefined,e.id===state.selected?'active':'');
    const select=tag('button',e.place,'event-button');
    select.type='button';select.dataset.id=e.id;select.setAttribute('aria-pressed',String(e.id===state.selected));
    const tdTitle=tag('td');tdTitle.append(select);
    const tdTime=tag('td');tdTime.append(makeTime(e.time));
    const mag=tag('td',e.mag===null?'—':`M${shortNumber(e.mag)}`,`magnitude-value${e.mag>=4.5?' high':''}`);
    tr.append(tdTitle,tdTime,mag,tag('td',e.depth===null?'—':`${shortNumber(e.depth)} km`),tag('td',str(e.revisions||0)));
    return tr;
  });
  if(!subset.length){
    const tr=tag('tr'); const td=tag('td',state.snapshot?'No events match the current view.':'No catalog yet.');td.colSpan=5;tr.append(td);visibleRows.push(tr);
  }
  body.replaceChildren(...visibleRows);
  if(focused){const b=[...body.querySelectorAll('button[data-id]')].find(item=>item.dataset.id===focused);b?.focus({preventScroll:true});}
  $('ledger-summary').textContent=subset.length?`Showing ${str(offset+1)}–${str(offset+subset.length)} of ${str(ordered.length)} events. CSV includes all events in this view.`:
    state.snapshot?'Try a different map region, magnitude, or time range.':'Waiting for a catalog to display.';
  $('pager').hidden=pages<=1;$('page-number').textContent=`Page ${state.page} of ${pages}`;
  $('previous').disabled=state.page<=1;$('next').disabled=state.page>=pages;
  $('export').disabled=!ordered.length;
}
function render() {
  const {visible,...rest}=visibleSet();
  const snapshot=state.snapshot;
  const stats=statistics(visible);
  const picked=visible.find(e=>e.id===state.selected);
  if(!picked)state.selected=null;
  setTime('generated',snapshot?.generated);setTime('observed',snapshot?.observed);
  $('observed-label').textContent=state.mode==='live'?'Checked by browser':'Snapshot observed';
  $('stat-count').textContent=snapshot?str(stats.count):'—';
  $('stat-count-note').textContent=snapshot?`of ${str(snapshot.events.length)} catalog entries`:'Within the current filters';
  $('stat-max').textContent=stats.maximum?`M${shortNumber(stats.maximum.mag)}`:'—';
  $('stat-max-note').textContent=stats.maximum?.place||'Largest visible magnitude';
  $('stat-max-note').title=stats.maximum?.place||'';
  $('stat-depth').textContent=stats.depth===null?'—':shortNumber(stats.depth)+' km';
  $('stat-depth-note').textContent=stats.depthCount?`${str(stats.depthCount)} known depth values`:'Visible events with known depth';
  $('stat-revisions').textContent=snapshot?str(stats.revisions):'—';
  $('stat-revision-note').textContent=state.mode!=='live'?'Versions from the loaded snapshot'
    :storageUsable?'Observed in this browser only':'Local storage off; this tab only';
  renderMap(visible);renderTimeline({visible,...rest});renderLedger(visible);renderInspector(picked);
}

const fullReplayTime=12_000;
function stopPlay() {
  if(state.playTimer!==null){clearInterval(state.playTimer);state.playTimer=null;}
  $('play').replaceChildren(tag('span','▶'),' Replay');
  $('play').firstElementChild.setAttribute('aria-hidden','true');
}
function togglePlay(){
  if(state.playTimer!==null){stopPlay();return;}
  if(state.cursor>=100)state.cursor=0;
  const initial=state.cursor;
  const start=performance.now();
  state.page=1;
  $('play').replaceChildren(tag('span','Ⅱ'),' Pause');
  $('play').firstElementChild.setAttribute('aria-hidden','true');
  render();
  state.playTimer=setInterval(()=>{
    state.cursor=Math.min(100,Math.round(initial+(performance.now()-start)/fullReplayTime*100));
    render();
    if(state.cursor>=100)stopPlay();
  },300);
}
function selectEvent(id,source){
  const found=visibleSet().visible.find(e=>e.id===id);
  if(!found)return;
  state.selected=id;
  if(source==='ledger'&&camera.mode==='globe'){camera.lon=found.lon;camera.lat=Math.max(-86,Math.min(86,found.lat));}
  if(source==='map'){
    const ordered=sortEvents(visibleSet().visible,$('sort').value);
    state.page=Math.floor(ordered.findIndex(e=>e.id===id)/pageSize)+1;
  }
  render();
  if(source==='ledger'){
    const button=[...$('event-rows').querySelectorAll('button[data-id]')].find(b=>b.dataset.id===id);
    button?.focus({preventScroll:true});
  }
  $('selection-announce').textContent=`Selected ${found.place}. Details are in the event inspector.`;
}

$('refresh').addEventListener('click',()=>void fetchLive());
$('demo-toggle').addEventListener('click',()=>void toggleReplay());
$('replay-file').addEventListener('change',e=>void importReplay(e.target.files[0]));
$('replay-step').addEventListener('change',e=>setObservation(Number(e.target.value)));
$('feed').addEventListener('change',()=>{
  state.feed=$('feed').value;state.selected=null;state.page=1;state.cursor=100;stopPlay();void fetchLive();
});
for(const id of ['region','minimum','query','sort']){
  $(id).addEventListener(id==='query'?'input':'change',()=>{
    if(id==='region'){[camera.lon,camera.lat]=regionCenters[$('region').value];}
    state.page=1;render();
  });
}
$('play').addEventListener('click',togglePlay);
$('scrub').addEventListener('input',()=>{
  stopPlay();state.cursor=Number($('scrub').value);state.page=1;render();
});
$('jump-latest').addEventListener('click',()=>{stopPlay();state.cursor=100;state.page=1;render();});
$('clear-event').addEventListener('click',()=>{
  state.selected=null;render();$('inspector-title').focus({preventScroll:true});
  $('selection-announce').textContent='Event selection cleared.';
});
$('markers').addEventListener('click',e=>{
  if(camera.blockClick)return;
  const id=e.target.closest('[data-id]')?.dataset.id;
  if(id)selectEvent(id,'map');
});
$('event-rows').addEventListener('click',e=>{
  const id=e.target.closest('button[data-id]')?.dataset.id;
  if(id)selectEvent(id,'ledger');
});
$('previous').addEventListener('click',()=>{state.page--;render();if($('previous').disabled)$('next').focus();});
$('next').addEventListener('click',()=>{state.page++;render();if($('next').disabled)$('previous').focus();});
$('export').addEventListener('click',()=>{
  const snapshot=state.snapshot;
  const events=sortEvents(visibleSet().visible,$('sort').value);
  if(!events.length||!snapshot)return;
  const data=csvExport(events,state.mode==='live'?'live-usgs':snapshot.mode==='fixture'?'synthetic-replay':'archived-usgs',
    snapshot.generated,snapshot.observed);
  const link=tag('a');
  link.href=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
  link.download=`seismotrace-${state.mode==='live'?'live':snapshot.mode==='fixture'?'example':'archive'}-${new Date(snapshot.observed).toISOString().slice(0,10)}.csv`;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
});

function projection(mode) {
  camera.mode=mode;
  const useGlobe=mode==='globe';
  $('map-viewport').dataset.projection=mode;
  $('globe-mode').setAttribute('aria-pressed',String(useGlobe));
  $('map-mode').setAttribute('aria-pressed',String(!useGlobe));
  $('flat-land').toggleAttribute('hidden',useGlobe);
  $('graticule').toggleAttribute('hidden',useGlobe);
  $('globe-surface').hidden=!useGlobe;
  $('map-instructions').textContent=useGlobe
    ?'Drag or use arrow keys to rotate. Select an event in the ledger to center it.'
    :'Select a marker or a ledger row to inspect the catalog record.';
  $('quake-map').tabIndex=useGlobe?0:-1;
  renderMap(visibleSet().visible);
}
function rotate(lon,lat) {
  camera.lon=wrapLongitude(lon);
  camera.lat=Math.max(-86,Math.min(86,lat));
  if(!camera.nextFrame){
    camera.nextFrame=true;
    requestAnimationFrame(()=>{
      camera.nextFrame=false;
      if(camera.mode==='globe')renderMap(visibleSet().visible);
    });
  }
}
$('globe-mode').addEventListener('click',()=>projection('globe'));
$('map-mode').addEventListener('click',()=>projection('flat'));
const map=$('quake-map');
map.addEventListener('keydown',e=>{
  if(camera.mode!=='globe')return;
  const offset={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,10],ArrowDown:[0,-10]};
  if(!Object.hasOwn(offset,e.key))return;
  e.preventDefault();
  rotate(camera.lon+offset[e.key][0],camera.lat+offset[e.key][1]);
});
map.addEventListener('pointerdown',e=>{
  camera.blockClick=false;
  if(camera.mode!=='globe'||!e.isPrimary||e.button!==0)return;
  camera.gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lon:camera.lon,lat:camera.lat,drag:false};
});
map.addEventListener('pointermove',e=>{
  const g=camera.gesture;
  if(!g||g.id!==e.pointerId)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(!g.drag&&Math.hypot(dx,dy)<5)return;
  if(!g.drag){
    g.drag=true;camera.blockClick=true;map.setPointerCapture(e.pointerId);
    $('map-viewport').dataset.dragging='true';
  }
  const amount=400/Math.max(240,map.clientWidth);
  rotate(g.lon-dx*amount,g.lat+dy*amount);
});
function endDrag(e) {
  if(camera.gesture?.id!==e.pointerId)return;
  camera.gesture=null;
  $('map-viewport').dataset.dragging='false';
  // Clear after the click generated by release has finished bubbling.
  setTimeout(()=>{camera.blockClick=false;},0);
}
map.addEventListener('pointerup',endDrag);
map.addEventListener('pointercancel',endDrag);
map.addEventListener('pointerleave',e=>{if(camera.gesture&&!camera.gesture.drag)endDrag(e);});

document.addEventListener('seismotrace:workspace',event=>{
  if(event.detail.personal){
    state.controller?.abort();state.controller=null;state.request++;
    $('refresh').removeAttribute('aria-busy');stopPlay();
  } else {
    render();if(state.mode==='live')void fetchLive();
  }
});
const setClock=()=>$('utc-clock').textContent=clock.format(Date.now())+' UTC';
renderGraticule();setClock();setInterval(setClock,1000);render();
setInterval(()=>{if(document.visibilityState==='visible'&&!state.controller&&state.mode==='live')void fetchLive();},60_000);
void fetchLive();
