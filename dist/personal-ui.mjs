import {parseMeasurements,series,summarize} from './personal-data.mjs';
import {orthographic,wrapLongitude} from './model.mjs';
import {createGlobe} from './globe.mjs';

const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=text;
  if(cls)el.className=cls;
  return el;
};
const svg=(tag,attrs)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
  return el;
};
const number=new Intl.NumberFormat('en',{maximumSignificantDigits:6});
const fmt=value=>number.format(value);
const date=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
const input=$('personal-input'), format=$('personal-format'), metric=$('personal-metric');
const status=$('personal-status'), output=$('personal-output'), axis=$('personal-axis');
const location=$('personal-location');
let latest=null, mapped=[], globe=null, lon=0, lat=0;

function invalidate() {
  output.hidden=true;$('personal-warnings').hidden=true;
  status.textContent='';latest=null;mapped=[];
}
function updateHints() {
  const csv=format.value==='csv';
  $('personal-metric-control').hidden=csv;
  $('personal-hint').textContent=csv
    ?'Required header: magnitude. Optional: latitude and longitude together, time (UTC ISO 8601), depth_km, place. Up to 500 records.'
    :'Separate numbers with commas, spaces, or new lines. Up to 500 values.';
}
for(const el of [format,metric])el.addEventListener('change',()=>{
  invalidate();updateHints();
});
input.addEventListener('input',invalidate);
$('personal-clear').addEventListener('click',()=>{
  input.value='';invalidate();input.focus();status.textContent='Readings cleared.';
});

function statsView(rows) {
  const {count,min,max,mean,median}=summarize(rows);
  const unit=latest.metric==='depth'?' km':'';
  const cards=[['READINGS',String(count),'Accepted values'],
    ['AVERAGE',fmt(mean)+unit,'Arithmetic mean'],['MEDIAN',fmt(median)+unit,'Middle value'],
    ['LOW / HIGH',fmt(min)+' / '+fmt(max)+unit,'Smallest and largest']];
  $('personal-stats').replaceChildren(...cards.map(([title,value,note])=>{
    const card=node('article',undefined,'panel stat');
    card.append(node('span',title,'metric-kicker'),node('strong',value),node('small',note));
    return card;
  }));
}
function chartView() {
  if(!latest)return;
  const chosen=axis.value, values=series(latest.rows,chosen);
  const title=latest.metric==='depth'?'Depth (km)':'Magnitude';
  const x0=values[0].x,x1=values[values.length-1].x;
  const {min:y0,max:y1}=summarize(values.map(({y})=>({value:y})));
  const plotX=x=>x0===x1?300:16+(x-x0)/(x1-x0)*568;
  const plotY=y=>y0===y1?110:200-(y-y0)/(y1-y0)*180;
  const chart=$('personal-chart');
  chart.setAttribute('aria-label',`${title} for ${values.length} readings by ${chosen==='time'?'UTC event time':'input order'}. Lowest ${fmt(y0)}; highest ${fmt(y1)}. Exact values in the readings table.`);
  const grid=[20,65,110,155,200].map(y=>svg('line',{x1:16,x2:584,y1:y,y2:y,class:'personal-gridline'}));
  const points=values.map(({x,y})=>[plotX(x),plotY(y)]);
  const line=svg('polyline',{points:points.map(p=>p.join(',')).join(' '),class:'personal-line'});
  chart.replaceChildren(...grid,line,...points.flatMap(([x,y],i)=>{
    const point=svg('circle',{cx:x,cy:y,r:points.length>100?2.1:4,class:'personal-dot'});
    const label=svg('title',{});
    label.textContent=`${chosen==='time'?date(values[i].x):'Reading '+values[i].x}: ${fmt(values[i].y)}`;
    point.append(label);
    point.dataset.reading=String(i+1);
    return [point,svg('circle',{cx:x,cy:y,r:points.length>100?4:9,class:'personal-reading-target','data-reading-target':i+1})];
  }));
  const slider=$('chart-reading');
  const picker=$('chart-inspect'), detail=$('chart-reading-detail');
  picker.hidden=!values.length;
  slider.max=String(values.length);slider.value='1';slider.disabled=values.length<2;
  function select(){
    const n=Number(slider.value);
    const v=values[n-1];
    const reading=chosen==='time'?date(v.x):`Reading ${v.x} of ${values.length}`;
    const text=`${reading}: ${fmt(v.y)}${latest.metric==='depth'?' km':''}`;
    detail.textContent=text;slider.setAttribute('aria-valuetext',text);
    for(const point of chart.querySelectorAll('[data-reading]'))point.classList.toggle('active',point.dataset.reading===slider.value);
  }
  slider.oninput=select;
  chart.onclick=event=>{
    const entry=event.target.closest('[data-reading-target]')?.dataset.readingTarget;
    if(entry){slider.value=entry;select();}
  };
  select();
  const span=chosen==='time'?(x0===x1?date(x0):date(x0)+' to '+date(x1)):'Input order';
  const excluded=latest.rows.length-values.length;
  $('personal-chart-note').textContent=`${title} · ${span}${excluded?` · ${excluded} without timestamps omitted from this chart`:''}`;
}
axis.addEventListener('change',chartView);
function drawMap() {
  if(!mapped.length)return;
  globe??=createGlobe($('personal-surface'));
  globe(lon,lat);
  const shapes=[];
  for(const row of mapped){
    const p=orthographic(row.lon,row.lat,lon,lat);
    if(!p)continue;
    const circle=svg('circle',{cx:p.x,cy:p.y,r:String(row.index)===location.value?6:3.6,class:'personal-pin'});
    const tip=svg('title',{});
    tip.textContent=(row.place||'Line '+row.index)+' · M'+fmt(row.value);
    circle.append(tip);shapes.push(circle);
  }
  $('personal-map').replaceChildren(...shapes);
  $('personal-map-note').textContent=`${shapes.length} on this side · ${mapped.length} of ${latest.rows.length} accepted readings have coordinates.`;
}
function centerMap() {
  const row=mapped.find(r=>String(r.index)===location.value);
  if(row){lon=row.lon;lat=row.lat;drawMap();}
}
location.addEventListener('change',centerMap);
for(const btn of document.querySelectorAll('[data-rotate]'))btn.addEventListener('click',()=>{
  lon=wrapLongitude(lon+Number(btn.dataset.rotate));drawMap();
});
function resultsView() {
  const {rows,metric}=latest;
  const timed=rows.filter(r=>r.time!==null).length;
  $('personal-axis-control').hidden=!timed;
  axis.value=timed===rows.length?'time':'order';
  statsView(rows);chartView();
  mapped=rows.filter(r=>r.lat!==null&&r.lon!==null);
  $('personal-map-panel').hidden=!mapped.length;
  location.replaceChildren(...mapped.map(r=>{
    const opt=node('option',r.place?`${r.place} (line ${r.index})`:`Line ${r.index} · ${r.lat}, ${r.lon}`);
    opt.value=String(r.index);return opt;
  }));
  const csv=format.value==='csv';
  const headers=[csv?'CSV line':'Value #',metric==='depth'?'Depth (km)':'Magnitude',...(csv?['Place','Latitude','Longitude','Event time (UTC)','Depth (km)']:[])];
  $('personal-head').replaceChildren(...headers.map(name=>{const th=node('th',name);th.scope='col';return th;}));
  $('personal-rows').replaceChildren(...rows.map(r=>{
    const tr=node('tr');
    const present=n=>n===null?'—':String(n);
    tr.append(...[r.index,String(r.value),...(csv?[r.place||'—',present(r.lat),present(r.lon),r.time===null?'—':date(r.time),present(r.depth)]:[])].map(v=>node('td',String(v))));
    return tr;
  }));
  output.hidden=false;
  if(mapped.length)centerMap();
}
function analyze(){
  invalidate();
  try {
    latest=parseMeasurements(input.value,format.value,metric.value);
    const {rows,issues}=latest;
    status.textContent=`${rows.length} accepted · ${issues.length} skipped.`;
    if(issues.length){
      const messages=issues.slice(0,20);
      if(issues.length>20)messages.push(`And ${issues.length-20} more. Check the input for invalid values.`);
      $('personal-issues').replaceChildren(...messages.map(msg=>node('li',msg)));
      $('personal-warnings').hidden=false;
    }
    if(rows.length)resultsView();
  } catch (error) {
    status.textContent=error.message;
  }
}
$('personal-form').addEventListener('submit',event=>{event.preventDefault();analyze();});
updateHints();
