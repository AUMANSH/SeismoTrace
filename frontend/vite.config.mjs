import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
const root=fileURLToPath(new URL('.',import.meta.url));
// Keep navigation on one release, even when a browser has older route HTML cached.
const release=createHash('sha256');
const generatedInputs=['app.mjs','personal-ui.mjs','personal-data.mjs','model.mjs','globe.mjs','styles.css','land.svg','mark.svg','manrope-variable.ttf'];
for(const file of [...readdirSync(root).filter(f=>/\.(jsx|css|html|json|mjs)$/.test(f)),...generatedInputs.map(f=>'../dist/'+f)].sort()){
  release.update(file+'\0').update(readFileSync(resolve(root,file))).update('\0');
}
export default defineConfig({
  define:{__RELEASE_VERSION__:JSON.stringify(release.digest('hex').slice(0,12))},
  root,base:'./',
  build:{outDir:resolve(root,'../dist'),emptyOutDir:false,assetsDir:'',
    rollupOptions:{input:Object.fromEntries(['index','live','replay','analyze','method'].map(name=>[name,resolve(root,name+'.html')]))}},
});
