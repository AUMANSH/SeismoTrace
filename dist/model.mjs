/** Pure catalog normalization, windowing, comparison, and export. */
export const FEEDS = Object.freeze({
  all_day: { label: 'Past day · all events', hours: 24 },
  all_hour: { label: 'Past hour · all events', hours: 1 },
  '2.5_week': { label: 'Past week · M2.5+', hours: 168 },
  '4.5_month': { label: 'Past 30 days · M4.5+', hours: 720 },
});
export const REGIONS = Object.freeze({
  world: { label:'Global view', west:-180, east:180, south:-90, north:90 },
  northAmerica: { label:'North America', west:-180, east:-45, south:5, north:84 },
  southAmerica: { label:'South America', west:-96, east:-28, south:-65, north:16 },
  europeAfrica: { label:'Europe & Africa', west:-28, east:65, south:-38, north:75 },
  asiaPacific: { label:'Asia–Pacific', west:65, east:180, south:-55, north:75 },
});

const MAX_EVENTS = 12_000;
const HISTORY_TTL = 32 * 86_400_000;
const MAX_HISTORY = 3000;
const finite = n => typeof n === 'number' && Number.isFinite(n);
const asText = (value, max=250) => typeof value === 'string' ? value.trim().slice(0,max) : '';
const asNumber = n => finite(n) ? n : null;
const coord = (n, bound) => finite(n) && Math.abs(n) <= bound;
const millis = n => finite(n) && n >= 0 && n <= 253_402_300_799_999 ? n : null;
function isoMillis(n) {
  return typeof n === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/.test(n) ? millis(Date.parse(n)) : null;
}
const validId = id => typeof id === 'string' && /^[a-z0-9_.:-]{1,80}$/i.test(id);
export function feedUrl(key) {
  if (!Object.hasOwn(FEEDS,key)) throw new Error('Unknown USGS feed.');
  return `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${key}.geojson`;
}
function safeEventUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin !== 'https://earthquake.usgs.gov' || url.username || url.password ||
        !/^\/earthquakes\/eventpage\/[a-z0-9_:-]+\/?$/i.test(url.pathname)) return null;
    return url.origin + url.pathname;
  } catch {
    return null;
  }
}
function selectLatest(events) {
  const byId = new Map();
  for (const event of events) {
    const prior = byId.get(event.id);
    if (!prior || (event.updated ?? event.time) > (prior.updated ?? prior.time)) byId.set(event.id,event);
  }
  return [...byId.values()];
}

export function normalizeGeoJson(payload) {
  if (!payload || payload.type !== 'FeatureCollection' || !Array.isArray(payload.features)
      || payload.features.length > MAX_EVENTS)
    throw new Error('Malformed or oversized GeoJSON feed.');
  const generated = millis(payload.metadata?.generated);
  if (generated === null) throw new Error('Missing USGS generation time.');
  const events = [];
  let skipped = 0;
  for (const feature of payload.features) {
    const p=feature?.properties;
    const c=feature?.geometry?.coordinates;
    if (!p || !validId(feature.id) || feature.geometry?.type !== 'Point' || !Array.isArray(c) ||
        !coord(c[0],180) || !coord(c[1],90) || millis(p.time) === null) {
      skipped++; continue;
    }
    events.push({
      id:feature.id, place:asText(p.place)||'Location not supplied', eventType:asText(p.type,45),
      mag:asNumber(p.mag), depth:asNumber(c[2]), lon:c[0], lat:c[1], time:p.time,
      updated:millis(p.updated), status:asText(p.status,45), magType:asText(p.magType,20),
      url:safeEventUrl(p.url),
    });
  }
  if (skipped && !events.length) throw new Error('All catalog records were malformed.');
  return {generated, events:selectLatest(events), skipped};
}

export function parseReplay(payload) {
  if (!payload || payload.schema_version !== 1)
    throw new Error('Expected a SeismoTrace schema version 1 file.');
  const stack = payload.kind === 'seismotrace-replay' ? payload.snapshots : [payload];
  if (!Array.isArray(stack) || !stack.length || stack.length>48)
    throw new Error('A replay must contain 1–48 snapshots.');
  const normalized=stack.map(snapshot=>{
    const mode=snapshot?.source?.mode;
    const feed=snapshot?.source?.feed;
    const observed=isoMillis(snapshot?.observed_at);
    const generated=isoMillis(snapshot?.source?.generated_at);
    const asOf=isoMillis(snapshot?.as_of);
    if (snapshot?.schema_version!==1 || !['fixture','live'].includes(mode) ||
        (!Object.hasOwn(FEEDS,feed) && !(mode==='fixture' && feed==='fixture:replay')) || observed===null ||
        !Array.isArray(snapshot.events) || snapshot.events.length>MAX_EVENTS)
      throw new Error('Invalid snapshot header, feed, or observation time.');
    const events=snapshot.events.map(e=>{
      const time=isoMillis(e?.time);
      if (!validId(e?.id)||!coord(e.longitude,180)||!coord(e.latitude,90)||time===null)
        throw new Error('A replay contains an invalid event.');
      return {
        id:e.id, place:asText(e.place)||asText(e.title)||'Location not supplied',
        eventType:asText(e.event_type,45), mag:asNumber(e.magnitude), depth:asNumber(e.depth_km),
        lon:e.longitude, lat:e.latitude, time, updated:isoMillis(e.updated), status:asText(e.status,45),
        magType:asText(e.magnitude_type,20), url:mode==='live'?safeEventUrl(e.url):null,
        firstSeen:isoMillis(e.first_seen_at), lastChange:isoMillis(e.version_first_seen_at), revisions:Number.isSafeInteger(e.revision)&&e.revision>0?e.revision-1:0,
      };
    });
    return {mode,feed,observed,generated,asOf,events:selectLatest(events)};
  });
  if (new Set(normalized.map(s=>s.mode+':'+s.feed)).size !== 1)
    throw new Error('A replay must use one source mode and one feed.');
  return normalized.sort((a,b)=>a.observed-b.observed);
}

// Model changes; raw catalog "updated" alone does not imply any field below changed.
function revisionSignature(e) {
  return JSON.stringify([e.mag,e.depth,e.lon,e.lat,e.time,e.status,e.place,e.eventType,e.magType]);
}

export function restoreHistory(storage) {
  try {
    const entries=JSON.parse(storage.getItem('seismotrace-observations-v1'));
    if (!Array.isArray(entries)) return new Map();
    return new Map(entries.slice(0,MAX_HISTORY).filter(r=>Array.isArray(r)&&validId(r[0])&&
      millis(r[1]?.lastSeen)!==null&&millis(r[1].firstSeen)!==null&&typeof r[1].signature==='string'&&
      r[1].signature.length<=1500 && Number.isSafeInteger(r[1].revisions)&&r[1].revisions>=0
    ).map(([id,value])=>[id,{...value,changed:millis(value.changed),upstream:millis(value.upstream)}]));
  } catch {return new Map();}
}

export function persistHistory(storage, history) {
  try { storage.setItem('seismotrace-observations-v1',JSON.stringify([...history]));return true; }
  catch {return false;}
}

export function observe(events, prior, observed) {
  const next=new Map([...prior].filter(([,item])=>observed-item.lastSeen<=HISTORY_TTL));
  const decorated=events.map(event=>{
    const before=next.get(event.id);
    const upstream=event.updated??event.time;
    const signature=revisionSignature(event);
    const stale=before && before.upstream!==null && upstream<before.upstream;
    const changed=before && !stale && before.signature!==signature;
    const item=before ? {
      ...before, lastSeen:Math.max(before.lastSeen,observed),
      signature:stale?before.signature:signature, upstream:stale?before.upstream:upstream,
      revisions:before.revisions+Number(Boolean(changed)), changed:changed?observed:before.changed,
    } : {signature, upstream, firstSeen:observed, lastSeen:observed, revisions:0, changed:null};
    next.set(event.id,item);
    return {...event,firstSeen:item.firstSeen,revisions:item.revisions,lastChange:item.changed};
  });
  const bounded=[...next].sort((a,b)=>b[1].lastSeen-a[1].lastSeen).slice(0,MAX_HISTORY);
  return {history:new Map(bounded),events:decorated};
}

export function filterEvents(events, { region='world', min='', query='' }={}) {
  const r=Object.hasOwn(REGIONS,region)?REGIONS[region]:REGIONS.world;
  const needle=query.trim().toLocaleLowerCase('en-US');
  const threshold=(min === '' || min == null) ? null : Number(min);
  return events.filter(e=>(
    e.lon>=r.west&&e.lon<=r.east&&e.lat>=r.south&&e.lat<=r.north&&
    (threshold===null || Number.isFinite(threshold)&&e.mag!==null&&e.mag>=threshold) &&
    (!needle || e.place.toLocaleLowerCase('en-US').includes(needle)||e.id.toLocaleLowerCase('en-US').includes(needle))
  ));
}

export function project(lon,lat) {return [(lon+180)*1000/360,(90-lat)*500/180];}

export function frameRegion(key) {
  const r=Object.hasOwn(REGIONS,key)?REGIONS[key]:REGIONS.world;
  const [x,y]=project(r.west,r.north);
  const [right,bottom]=project(r.east,r.south);
  return [x,y,right-x,bottom-y];
}

export function timelineBounds(generated, feed) {
  const horizon=feed==='fixture:replay'?1:(Object.hasOwn(FEEDS,feed)?FEEDS[feed].hours:24);
  return {start:generated-horizon*3600000,end:generated};
}
export function bucketTimes(events,start,end,bins=38) {
  const counts=Array(bins).fill(0);
  const span=Math.max(1,end-start);
  for (const {time} of events) {
    if (time<start||time>end) continue;
    const at=Math.min(bins-1,Math.floor((time-start)/span*bins));
    counts[at]++;
  }
  return counts;
}
export function statistics(events) {
  let maximum=null,sum=0;
  const depths=[];
  for (const e of events) {
    if (finite(e.mag)&&(!maximum||e.mag>maximum.mag)) maximum=e;
    if (finite(e.depth)) depths.push(e.depth);
    sum+= e.revisions||0;
  }
  depths.sort((a,b)=>a-b);
  const n=depths.length;
  const mid=Math.floor(n/2);
  const depth=n===0?null:n%2?depths[mid]:(depths[mid-1]+depths[mid])/2;
  return {count:events.length,maximum,depth,depthCount:n,revisions:sum};
}
export function sortEvents(events,sort) {
  const fallback=(a,b)=>b.time-a.time||(a.id>b.id?1:a.id<b.id?-1:0);
  const asc=(a,b)=>a===b?0:a===null?1:b===null?-1:a-b;
  return [...events].sort(sort==='magnitude'?(a,b)=>asc(b.mag,a.mag)*(a.mag===null||b.mag===null?-1:1)||fallback(a,b)
    :sort==='depth'?(a,b)=>asc(a.depth,b.depth)||fallback(a,b):fallback);
}

function csvCell(value) {
  if (value===null||value===undefined) return '';
  if (finite(value)) return String(value);
  const raw=String(value);
  const safe=/^[\t\r\n\u0000-\u0020]*[=+\-@]/.test(raw)||/^[\t\r\n]/.test(raw)?"'"+raw:raw;
  return '"'+safe.replaceAll('"','""')+'"';
}
export function csvExport(events, source, generated, observed) {
  const iso=n=>finite(n)?new Date(n).toISOString():null;
  const headings='id,place,event_type,magnitude,depth_km,latitude,longitude,origin_utc,usgs_updated_utc,first_observed_utc,observed_revisions,source_mode,feed_generated_utc,snapshot_observed_utc,source_url';
  const lines=events.map(e=>[e.id,e.place,e.eventType,e.mag,e.depth,e.lat,e.lon,
    iso(e.time),iso(e.updated),iso(e.firstSeen),e.revisions,source,iso(generated),iso(observed),e.url].map(csvCell).join(','));
  return [headings,...lines].join('\r\n')+'\r\n';
}

const RAD=Math.PI/180;
export const GLOBE_RADIUS=220;
export function wrapLongitude(lon) {return ((lon+180)%360+360)%360-180;}
/** Longitude/latitude on a unit sphere, rotated onto the camera plane. */
export function orthographic(lon,lat,centerLon,centerLat,r=GLOBE_RADIUS) {
  const phi=lat*RAD,phi0=centerLat*RAD,delta=(lon-centerLon)*RAD;
  const cp=Math.cos(phi);
  const x=cp*Math.sin(delta);
  const y=Math.cos(phi0)*Math.sin(phi)-Math.sin(phi0)*cp*Math.cos(delta);
  const depth=Math.sin(phi0)*Math.sin(phi)+Math.cos(phi0)*cp*Math.cos(delta);
  return depth>=0?{x:500+r*x,y:250-r*y,depth}:null;
}
