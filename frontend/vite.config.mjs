import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const root=fileURLToPath(new URL('.',import.meta.url));
const runtime=createHash('sha256');
for(const file of ['app.mjs','personal-ui.mjs'])runtime.update(readFileSync(resolve(root,'../dist',file)));
export default defineConfig({
  define:{__RUNTIME_VERSION__:JSON.stringify(runtime.digest('hex').slice(0,12))},
  root,base:'./',
  build:{outDir:resolve(root,'../dist'),emptyOutDir:false,assetsDir:'',
    rollupOptions:{input:Object.fromEntries(['index','live','replay','analyze','method'].map(name=>[name,resolve(root,name+'.html')]))}},
});
