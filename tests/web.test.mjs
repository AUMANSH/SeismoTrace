import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  FEEDS,feedUrl,normalizeGeoJson,parseReplay,observe,restoreHistory,persistHistory,filterEvents,
  project,frameRegion,orthographic,wrapLongitude,timelineBounds,bucketTimes,statistics,sortEvents,csvExport,
} from '../dist/model.mjs';

const moment = Date.parse('2025-03-15T12:05:00Z');
function feature({id='usfixture',mag=4.2,place='Near coast', updated=moment,coords=[144.3,39.5,15],url}={}) {
  return {id,type:'Feature',properties:{time:moment-120_000,updated,place,mag,status:'automatic',magType:'mb',
    type:'earthquake',url:url??`https://earthquake.usgs.gov/earthquakes/eventpage/${id}`},geometry:{type:'Point',coordinates:coords}};
}
const message=(features)=>({type:'FeatureCollection',metadata:{generated:moment},features});
const event=normalizeGeoJson(message([feature()])).events[0];
const readFixture=()=>JSON.parse(readFileSync(new URL('./replay.fixture.json',import.meta.url),'utf8'));

test('fixed feed URL allowlist, including inherited keys rejection',()=>{
  for(const key of Object.keys(FEEDS)) assert.match(feedUrl(key),/^https:\/\/earthquake\.usgs\.gov\/earthquakes\/feed\/v1\.0\/summary\/.+\.geojson$/);
  assert.throws(()=>feedUrl('https://example.org/'));
  assert.throws(()=>feedUrl('constructor'));
});
test('GeoJSON validates shape and deduplicates by latest update',()=>{
  const source=message([feature(),feature({mag:5.2,updated:moment+1000}),feature({id:'invalid/ID'}),feature({id:'badcoord',coords:[181,0,1]})]);
  assert.equal(normalizeGeoJson(source).events[0].mag,5.2);
  assert.equal(normalizeGeoJson(source).skipped,2);
  assert.throws(()=>normalizeGeoJson(message([feature({coords:[200,1,2]})])));
});
test('external or credential-bearing event links are removed',()=>{
  for(const url of ['https://example.org/','https://evil@earthquake.usgs.gov/earthquakes/eventpage/abc',
    'javascript:alert(1)','https://earthquake.usgs.gov/arbitrary']){
    assert.equal(normalizeGeoJson(message([feature({url})])).events[0].url,null);
  }
  const url='https://earthquake.usgs.gov/earthquakes/eventpage/abc?query=secret';
  assert.equal(normalizeGeoJson(message([feature({url})])).events[0].url,'https://earthquake.usgs.gov/earthquakes/eventpage/abc');
});
test('bundled replay bridges pipeline metadata into three revisions of one event',()=>{
  const snapshots=parseReplay(readFixture());
  assert.deepEqual(snapshots.map(s=>s.events.length),[2,3,3,3]);
  assert.deepEqual(snapshots.map(s=>s.events.find(e=>e.id==='sample-jp').revisions),[0,0,1,2]);
  assert.deepEqual(snapshots.map(s=>s.events.find(e=>e.id==='sample-jp').mag),[4.8,4.8,4.5,4.6]);
  assert.ok(snapshots.every(s=>s.mode==='fixture'&&s.events.every(e=>e.url===null)));
  assert.equal(parseReplay(readFixture().snapshots[0]).length,1);
});
test('invalid and mixed replay data cannot be loaded',()=>{
  assert.throws(()=>parseReplay({schema_version:2}));
  const payload=readFixture();
  payload.snapshots[0].events[0].longitude='0';
  assert.throws(()=>parseReplay(payload));
  const mixed=readFixture();
  mixed.snapshots[0].source.mode='live';
  mixed.snapshots[0].source.feed='all_day';
  assert.throws(()=>parseReplay(mixed));
});
test('browser revisions count measured fields, ignore stale observations',()=>{
  let r=observe([event],new Map(),moment+1);
  r=observe([{...event,updated:moment+2}],r.history,moment+3);
  assert.equal(r.events[0].revisions,0);
  r=observe([{...event,mag:4.4,updated:moment+4}],r.history,moment+5);
  assert.equal(r.events[0].revisions,1);
  r=observe([event],r.history,moment+6);
  assert.equal(r.events[0].revisions,1);
  assert.equal(r.events[0].firstSeen,moment+1);
  assert.equal(r.events[0].lastChange,moment+5);
  r=observe([event],r.history,moment+33*86400_000);
  assert.equal(r.events[0].revisions,0,'expired client observation resets counter');
});
test('local history persists safely and handles invalid or disabled storage',()=>{
  const data=new Map();
  const storage={setItem:(key,value)=>data.set(key,value),getItem:key=>data.get(key)};
  const orig=observe([event],new Map(),moment+1).history;
  assert.equal(persistHistory(storage,orig),true);
  assert.deepEqual(restoreHistory(storage),orig);
  assert.deepEqual(restoreHistory({getItem(){throw Error('disabled');}}),new Map());
  assert.equal(persistHistory({setItem(){throw Error('quota');}},orig),false);
});
test('region, search and unknown magnitude filters combine',()=>{
  const events=[event,{...event,id:'unknown',mag:null},{...event,id:'atlantic',lon:-100}];
  assert.deepEqual(filterEvents(events,{region:'asiaPacific',min:'4',query:'COAST'}).map(e=>e.id),['usfixture']);
  assert.deepEqual(filterEvents(events,{query:'atlantic'}).map(e=>e.id),['atlantic']);
  assert.deepEqual(project(0,0),[500,250]);
  assert.deepEqual(frameRegion('world'),[0,0,1000,500]);
});
test('equal end timestamps bucket last, empty median stays unknown, null sorts last',()=>{
  assert.deepEqual(bucketTimes([{time:0},{time:20},{time:21}],0,20,2),[1,1]);
  assert.equal(timelineBounds(moment,'all_hour').start,moment-3_600_000);
  assert.equal(statistics([{...event,depth:null}]).depth,null);
  assert.equal(statistics([{...event,depth:4},event]).depth,9.5);
  assert.deepEqual(sortEvents([{...event,id:'z',mag:null},event],'magnitude').map(e=>e.id),['usfixture','z']);
});
test('CSV protects formula strings, quotes embedded punctuation, keeps numeric negatives',()=>{
  const out=csvExport([{...event,place:' =SUM(1,2)',mag:-0.9,id:'value:"x"'}],'live-usgs',moment,moment);
  assert.ok(out.includes('"\' =SUM(1,2)"'));
  assert.ok(out.includes('"value:""x"""'));
  assert.ok(out.includes(',-0.9,'));
  assert.ok(out.includes('2025-03-15T12:05:00.000Z'));
});

test('orthographic rotation centers a known event and clips the back hemisphere',()=>{
  assert.deepEqual(orthographic(144.22,39.6,144.22,39.6),{x:500,y:250,depth:1});
  assert.equal(orthographic(180,0,0,0),null);
  assert.ok(orthographic(89,0,0,0).x>719);
  assert.ok(orthographic(-89,0,0,0).x<281);
  assert.equal(wrapLongitude(192),-168);
});
