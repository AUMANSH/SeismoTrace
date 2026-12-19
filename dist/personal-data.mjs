/** Parse user-provided measurements without network or browser storage. */
const MAX_ROWS=500, MAX_CHARS=64_000;
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
function value(s, name, min=-1e6, max=1e6) {
  const n=Number(s);
  if(!numeric.test(s)||!Number.isFinite(n)||n<min||n>max)
    throw new Error(`${name} must be a number from ${min} to ${max}.`);
  return n;
}
function fields(line) {
  // One CSV record per physical line; supports quoted commas and doubled quotes.
  const pattern=/(?:\s*"((?:[^"]|"")*)"\s*|([^",]*))(,|$)/gy;
  const result=[];
  while(true){
    const m=pattern.exec(line);
    if(!m)throw new Error('Invalid CSV quoting.');
    result.push((m[1]===undefined?m[2]:m[1].replace(/""/g,'"')).trim());
    if(!m[3])return result;
  }
}
function utc(s) {
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?Z$/.exec(s);
  const t=Date.parse(s);
  if(!m||!Number.isFinite(t)||new Date(t).toISOString().slice(0,19)!==s.slice(0,19))
    throw new Error('Time must be a valid UTC timestamp, e.g. 2026-01-02T08:00:00Z.');
  return t;
}
const allowed=new Set(['magnitude','latitude','longitude','time','depth_km','place']);
const sampleNumbers={magnitude:'4.8, 5.2, 4.5',depth:'10, 25.5, 8'};
export function example(format,metric) {
  if(format==='numbers') return sampleNumbers[metric];
  return 'magnitude,latitude,longitude,time,depth_km,place\n4.8,38.2,142.1,2026-01-02T08:00:00Z,24,"Offshore, Japan"\n5.2,36.4,141.2,2026-01-02T11:00:00Z,38,Pacific coast\n4.5,39.1,143.2,2026-01-02T15:00:00Z,16,North Pacific';
}
export function parseMeasurements(input,format='numbers',metric='magnitude') {
  if(input.length>MAX_CHARS)throw new Error('Input is too long. Paste at most 64,000 characters.');
  if(!input.trim())throw new Error('Enter some numbers or paste a CSV before analyzing.');
  const rows=[], issues=[];
  if(format==='numbers'){
    const tokens=input.trim().split(/[\s,;]+/).filter(Boolean);
    if(!tokens.length)throw new Error('Enter at least one number.');
    if(tokens.length>MAX_ROWS)throw new Error('Enter no more than 500 values.');
    tokens.forEach((s,i)=>{
      try { rows.push({index:i+1,value:value(s,'Reading'),lat:null,lon:null,time:null,depth:null,place:''}); }
      catch(e){issues.push(`Value ${i+1}: ${e.message}`);}
    });
    return {rows,issues,metric};
  }
  const lines=input.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/).map((line,i)=>({line,i:i+1})).filter(({line})=>line.trim());
  if(lines.length>MAX_ROWS+1)throw new Error('Paste no more than 500 records plus the header.');
  const header=fields(lines[0].line).map(s=>s.toLowerCase());
  if(!header.includes('magnitude')||new Set(header).size!==header.length||header.some(s=>!allowed.has(s)))
    throw new Error('CSV needs a magnitude column. Optional columns: latitude, longitude, time, depth_km, place.');
  if(header.includes('latitude')!==header.includes('longitude'))
    throw new Error('Include both latitude and longitude columns, or neither.');
  if(lines.length<2)throw new Error('Add at least one CSV record below the header.');
  for(const {line,i} of lines.slice(1)){
    try {
      const f=fields(line);
      if(f.length!==header.length)throw new Error('Column count does not match the header.');
      const item=Object.fromEntries(header.map((name,j)=>[name,f[j]]));
      const hasLat=Boolean(item.latitude),hasLon=Boolean(item.longitude);
      if(hasLat!==hasLon)throw new Error('Provide both coordinates, or leave both blank.');
      rows.push({index:i,value:value(item.magnitude,'Magnitude'),
        lat:hasLat?value(item.latitude,'Latitude',-90,90):null,
        lon:hasLon?value(item.longitude,'Longitude',-180,180):null,
        time:item.time?utc(item.time):null,depth:item.depth_km?value(item.depth_km,'Depth'):null,
        place:(item.place||'').slice(0,120)});
    } catch(e){issues.push(`Line ${i}: ${e.message}`);}
  }
  return {rows,issues,metric:'magnitude'};
}
export function summarize(rows) {
  if(!rows.length)return null;
  const sorted=rows.map(r=>r.value).sort((a,b)=>a-b);
  const count=sorted.length,mid=Math.floor(count/2);
  return {count,min:sorted[0],max:sorted[count-1],mean:sorted.reduce((sum,n)=>sum+n,0)/count,
    median:count%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2};
}
export function series(rows,axis) {
  return axis==='time'
    ?rows.filter(r=>r.time!==null).slice().sort((a,b)=>a.time-b.time||a.index-b.index).map(r=>({x:r.time,y:r.value}))
    :rows.map((r,i)=>({x:i+1,y:r.value}));
}
