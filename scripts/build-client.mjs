import {build} from 'esbuild';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const result=await build({entryPoints:[resolve(root,'src/client/index.js')],bundle:true,platform:'browser',format:'cjs',target:'es2022',external:['react'],minify:true,legalComments:'eof',write:false,outfile:'skyforge-client.cjs'});
const body=result.outputFiles[0].text;
const output=['window.__ModuleLoader__.load({','id:"dsh-skyforge",','factory:function(require){','const module={exports:{}};','const exports=module.exports;',body,'return module.exports.default || module.exports;','}','});',''].join('\n');
const target=resolve(root,'lib/client.js');await mkdir(dirname(target),{recursive:true});await writeFile(target,output,'utf8');
console.log('Built bundled DSH client: '+target+' ('+Buffer.byteLength(output)+' bytes)');
