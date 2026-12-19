/** Locally textured orthographic sphere, reverse-projected per pixel. */
import {GLOBE_RADIUS} from './model.mjs';
const N=400,W=1000,H=500;
const RAD=Math.PI/180;
const TAU=2*Math.PI;

export function createGlobe(canvas) {
  const ctx=canvas.getContext('2d');
  if(!ctx)return ()=>{};
  canvas.width=N;canvas.height=N;
  const frame=ctx.createImageData(N,N);
  const bitmap=new Float32Array(N*N*3);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=(y*N+x)*3, ex=((x+.5)*2/N)-1,ey=1-(y+.5)*2/N;
    bitmap[i]=ex;bitmap[i+1]=ey; bitmap[i+2]=Math.sqrt(1-ex*ex-ey*ey);
  }
  let texture=null, view=[-115,25], queued=false;
  const image=new Image();
  image.addEventListener('load',()=>{
    try {
      const surface=document.createElement('canvas');
      surface.width=W;surface.height=H;
      const input=surface.getContext('2d',{willReadFrequently:true});
      input.drawImage(image,0,0,W,H);
      texture=input.getImageData(0,0,W,H).data;
    } catch {texture=null;}
    pick(...view);
  });
  // Same origin asset; no map tiles, requests, or credentials are sent elsewhere.
  image.src='land.svg';

  function render() {
    queued=false;
    const [centerLon,centerLat]=view.map(deg=>deg*RAD);
    const sc=Math.sin(centerLat),cc=Math.cos(centerLat);
    for(let i=0,p=0;i<bitmap.length;i+=3,p+=4) {
      const x=bitmap[i],y=bitmap[i+1],z=bitmap[i+2];
      if(!Number.isFinite(z)){frame.data[p+3]=0;continue;}
      const lat=Math.asin(Math.max(-1,Math.min(1,y*cc+z*sc)));
      const lon=centerLon+Math.atan2(x,z*cc-y*sc);
      const xf=((lon/TAU+.5)%1+1)%1*W;
      const yf=(.5-lat/Math.PI)*H;
      const row=Math.max(0,Math.min(H-1,Math.floor(yf)));
      const q=(row*W+Math.floor(xf))*4;
      const alpha=texture?texture[q+3]/255:0;
      const light=Math.max(0,.48*z-.22*x+.22*y);
      const meridian=Math.abs(xf/ (W/12)-Math.round(xf/(W/12)));
      const parallel=Math.abs(yf/(H/6)-Math.round(yf/(H/6)));
      const grid=meridian<.008||parallel<.008?10:0;
      frame.data[p]   = 12+26*alpha+19*light+grid;
      frame.data[p+1] = 23+41*alpha+25*light+grid;
      frame.data[p+2] = 42+55*alpha+36*light+grid;
      frame.data[p+3] = 255;
    }
    ctx.putImageData(frame,0,0);
  }
  function pick(lon,lat) {
    view=[lon,lat];
    if(!queued){queued=true;requestAnimationFrame(render);}
  }
  canvas.style.width=`${2*GLOBE_RADIUS/10}%`;
  return pick;
}
