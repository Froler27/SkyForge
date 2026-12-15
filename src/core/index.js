import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {homedir} from 'node:os';
import {defaultRegistry,arkEndpoint} from './providers.js';
import {planReferences,materializeReferences,readLocalImage} from './references.js';
export {VIEW_ORDER} from './references.js';
export {defaultRegistry,createRegistry,buildArkRequest} from './providers.js';
const TERMINAL=new Set(['succeeded','failed','cancelled']);
export class ArkClient {
  constructor({apiKey=process.env.ARK_API_KEY,apiKeyProvider,fetchImpl=globalThis.fetch}={}) { this.key=apiKey; this.apiKeyProvider=apiKeyProvider; this.fetch=fetchImpl; }
  async call(method,path='',payload,signal) {
    const key=this.apiKeyProvider ? await this.apiKeyProvider() : this.key;
    if(!key) throw new Error('Ark API key is not configured. Set ARK_API_KEY for standalone SkyForge or save the key in the DSH SkyForge plugin.');
    const res=await this.fetch(arkEndpoint+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000)});
    if(!res.ok)throw new Error('Ark API HTTP '+res.status+'; inspect provider logs for details. No automatic paid retry.');
    return res.json();
  }
  async create(payload,signal) { const r=await this.call('POST','',payload,signal); if(!r.id)throw new Error('Missing task id; check provider before resubmitting'); return {id:r.id}; }
  status(id,signal) { if(typeof id!=='string'||!/^cgt-[A-Za-z0-9-]+$/.test(id))throw new Error('Invalid Ark task ID'); return this.call('GET','/'+encodeURIComponent(id),undefined,signal); }
}
export class SkyForge {
  constructor({registry=defaultRegistry(),clients={volcengine:new ArkClient()}}={}){this.registry=registry;this.clients=clients;}
  models(){return this.registry.list();}
  referencePlan(model,input={}){const adapter=this.registry.get(model);return planReferences(adapter,input);}
  estimate(model,input={}){const adapter=this.registry.get(model);const prepared=adapter.referenceViews?this.referencePlan(model,input).input:input;return {model,currency:'CNY',estimatedCost:adapter.estimate(prepared)};}
  async submit(model,input,{signal}={}){const adapter=this.registry.get(model);const plan=adapter.referenceViews?this.referencePlan(model,input):null;if(plan)adapter.estimate(plan.input);signal?.throwIfAborted();const payload=adapter.build(plan?await materializeReferences(plan,{signal}):input);const client=this.clients[adapter.provider];if(!client)throw new Error('No client for provider');return {...await client.create(payload,signal),model,provider:adapter.provider};}
  status(id,{provider='volcengine',signal}={}){if(!this.clients[provider])throw new Error('Unknown provider');return this.clients[provider].status(id,signal);}
  async wait(id,{provider='volcengine',intervalMs=5000,timeoutMs=900000,signal}={}){
    if(!Number.isFinite(intervalMs)||intervalMs<0||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw new Error('Invalid wait options');
    const deadline=Date.now()+timeoutMs;
    while(Date.now()<deadline){signal?.throwIfAborted();const task=await this.status(id,{provider,signal});if(TERMINAL.has(task.status))return task;await new Promise(r=>setTimeout(r,Math.min(intervalMs,Math.max(0,deadline-Date.now()))));}
    return {id,status:'timeout',message:'Resume using the same task ID. Do not resubmit.'};
  }
}
export function defaultOutputDirectory(){return resolve(process.env.SKYFORGE_OUTPUT_DIR || join(homedir(),'SkyForgeAssets'));}
export async function localImage(path){return readLocalImage(resolve(path));}
export async function downloadAsset(task,directory=defaultOutputDirectory(),{fetchImpl=globalThis.fetch,signal,maxBytes=256*1024*1024}={}){
  if(task.status!=='succeeded'||!task.content?.file_url)throw new Error('Task has not produced a file');
  if(!/^cgt-[A-Za-z0-9-]+$/.test(task.id))throw new Error('Invalid task ID');
  const url=new URL(task.content.file_url);if(url.protocol!=='https:'||url.username||url.password)throw new Error('Invalid download URL');
  const res=await fetchImpl(url,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(180000)]):AbortSignal.timeout(180000)});
  if(!res.ok||!res.body)throw new Error('Download failed: HTTP '+res.status);
  let length=0;const chunks=[];for await(const chunk of res.body){length+=chunk.length;if(length>maxBytes)throw new Error('Asset exceeds download limit');chunks.push(Buffer.from(chunk));}
  const bytes=Buffer.concat(chunks);const ext=bytes.subarray(0,4).equals(Buffer.from('glTF'))?'glb':bytes.subarray(0,2).equals(Buffer.from('PK'))?'zip':null;
  if(!ext)throw new Error('Unexpected asset format; expected ZIP or GLB');
  const folder=resolve(directory);await mkdir(folder,{recursive:true});const file=resolve(folder,task.id+'.'+ext);await writeFile(file,bytes,{flag:'wx'});
  return {id:task.id,path:file,format:ext,bytes:length};
}
