import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMeasurements,series,summarize} from '../dist/personal-data.mjs';

test('plain magnitudes support separators and retain input order',()=>{
  const {rows,issues}=parseMeasurements('4.8, 5.2\n4.5');
  assert.deepEqual(issues,[]);
  assert.deepEqual(series(rows,'order'),[{x:1,y:4.8},{x:2,y:5.2},{x:3,y:4.5}]);
  assert.deepEqual(summarize(rows),{count:3,min:4.5,max:5.2,mean:14.5/3,median:4.8});
});
test('depth and invalid tokens do not produce phantom zeroes',()=>{
  const r=parseMeasurements('0; -1   bad Infinity 1e1,', 'numbers','depth');
  assert.equal(r.metric,'depth');
  assert.deepEqual(r.rows.map(row=>row.value),[0,-1,10]);
  assert.equal(r.issues.length,2);
});
test('CSV handles mixed records, quotes, dates, and the dateline',()=>{
  const r=parseMeasurements('magnitude,time,longitude,latitude,place,depth_km\r\n4.8,2026-01-02T11:00:00Z,180,90,"Offshore, ""Japan""",24\r\n5.2,2026-01-02T08:00:00Z,-180,-90,,38\r\n4.5,,,,,','csv');
  assert.equal(r.issues.length,0);
  assert.equal(r.rows[0].place,'Offshore, "Japan"');
  assert.equal(r.rows[0].depth,24);
  assert.equal(r.rows[2].lon,null);
  assert.deepEqual(series(r.rows,'time').map(p=>p.y),[5.2,4.8]);
});
test('CSV skips bad coordinates, impossible dates, and malformed columns',()=>{
  const r=parseMeasurements('magnitude,latitude,longitude,time\n4.8,20,,\n5,91,180,\n4,,,2026-02-29T11:00:00Z\n3.2,2,5\n8,,,','csv');
  assert.equal(r.rows.length,1);
  assert.equal(r.rows[0].index,6);
  assert.match(r.issues[0],/^Line 2/);
  assert.equal(r.issues.length,4);
});
test('bad headers, empty input, and oversized input fail explicitly',()=>{
  assert.throws(()=>parseMeasurements('magnitude,latitude\n1,20','csv'),/both/);
  assert.throws(()=>parseMeasurements('magnitude,magnitude\n1,20','csv'),/magnitude column/);
  assert.throws(()=>parseMeasurements('','csv'),/Enter/);
  assert.throws(()=>parseMeasurements('1 '.repeat(501)),/500/);
  assert.throws(()=>parseMeasurements(' '.repeat(64001)),/64,000/);
});
test('CSV can provide both times and coordinates on each row',()=>{
  const r=parseMeasurements('magnitude,time,latitude,longitude\n4.8,2026-01-02T08:00:00Z,38.2,142.1\n5.2,2026-01-02T11:00:00Z,36.4,141.2\n4.5,2026-01-02T15:00:00Z,39.1,143.2','csv');
  assert.equal(r.rows.length,3);
  assert.deepEqual(r.issues,[]);
  assert.ok(r.rows.every(row=>row.lat!==null&&row.lon!==null&&row.time!==null));
});
