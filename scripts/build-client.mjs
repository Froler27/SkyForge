import {copyFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const source=resolve(root,'src/client/index.js');
const target=resolve(root,'lib/client.js');
await mkdir(dirname(target),{recursive:true});
await copyFile(source,target);
console.log('SkyForge DSH client bundle copied to lib/client.js');
