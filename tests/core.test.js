import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {SkyForge,ArkClient,defaultRegistry,downloadAsset,defaultOutputDirectory} from '../src/core/index.js';
const img='https://example.com/front.png';
test('three model capability and request adapters',()=>{
 const reg=defaultRegistry();assert.equal(reg.list().length,3);
 assert.match(reg.get('seed3d').build({images:[img]}).content[0].text,/--fileformat glb/);
 assert.throws(()=>reg.get('seed3d').build({images:[img,img]}));
 assert.throws(()=>reg.get('seed3d').build({images:[img],prompt:'cat'}));
 assert.match(reg.get('hyper3d').build({prompt:'cat'}).content[0].text,/cat/);
 assert.throws(()=>reg.get('hyper3d').build({prompt:'cat --material None'}));
 assert.throws(()=>reg.get('hitem3d').build({images:[img,img]}));
 assert.match(reg.get('hitem3d').build({images:[img,img],views:'1010'}).content[0].text,/--multi_images_bit 1010/);
 assert.throws(()=>reg.get('hitem3d').build({images:['data:image/png;base64,AAAA']}));
 assert.equal(reg.get('hitem3d').estimate({images:[img],resolution:'1536pro'}),13.05);
});
test('create, poll and wait use one POST only',async()=>{
 const calls=[];const client=new ArkClient({apiKey:'fake',fetchImpl:async(url,init)=>{calls.push({url,init});return Response.json(init.method==='POST'?{id:'cgt-example'}:{id:'cgt-example',status:'succeeded'});}});
 const f=new SkyForge({clients:{volcengine:client}});const task=await f.submit('hyper3d',{prompt:'cat'});
 assert.equal(task.id,'cgt-example');assert.equal((await f.wait(task.id)).status,'succeeded');
 assert.equal(calls.filter(x=>x.init.method==='POST').length,1);assert.match(calls[0].url,/contents\/generations\/tasks$/);
});
test('status forwards AbortSignal correctly and wait can poll',async()=>{
 const calls=[];
 const client=new ArkClient({apiKey:'fake',fetchImpl:async(url,init)=>{calls.push({url,init});return Response.json({id:'cgt-example',status:'succeeded'});}});
 const f=new SkyForge({clients:{volcengine:client}});
 const controller=new AbortController();
 const status=await f.status('cgt-example',{signal:controller.signal});
 assert.equal(status.status,'succeeded');
 assert.ok(calls[0].init.signal instanceof AbortSignal);
 assert.equal(calls[0].init.method,'GET');
 const waited=await f.wait('cgt-example',{intervalMs:0,timeoutMs:1000,signal:controller.signal});
 assert.equal(waited.status,'succeeded');
 assert.equal(calls.length,2);
});
test('credential provider is resolved on every request',async()=>{
 const keys=['first-key','rotated-key'];const headers=[];
 const client=new ArkClient({apiKeyProvider:async()=>keys.shift(),fetchImpl:async(_url,init)=>{headers.push(init.headers.Authorization);return Response.json({status:'ok'});}});
 await client.call('GET','/cgt-one');await client.call('GET','/cgt-two');
 assert.deepEqual(headers,['Bearer first-key','Bearer rotated-key']);
});
test('failed HTTP never retries paid create',async()=>{
 let calls=0;const c=new ArkClient({apiKey:'fake',fetchImpl:async()=>{calls++;return new Response('',{status:500});}});
 await assert.rejects(c.create({}),/500/);assert.equal(calls,1);
});
test('download saves recognized ZIP and refuses overwrite',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'skyforge-'));
 try{const task={id:'cgt-example',status:'succeeded',content:{file_url:'https://example.com/a.zip'}};const fake=async()=>new Response(Buffer.from('PKmock'));
 const result=await downloadAsset(task,dir,{fetchImpl:fake});assert.equal(result.format,'zip');assert.equal((await readFile(result.path)).toString(),'PKmock');
 await assert.rejects(downloadAsset(task,dir,{fetchImpl:fake}),/EEXIST/);}finally{await rm(dir,{recursive:true,force:true});}
});
test('default output directory is user-local SkyForgeAssets',()=>{assert.match(defaultOutputDirectory(),/SkyForgeAssets$/);});
test('native registration and one-shot approval fail closed',async()=>{
 const {registerSkyForge}=await import('../src/dsh/register.js');const tools=new Map();let decision='unavailable',submits=0;let provider;
 const ctx={tools:{register:t=>tools.set(t.name,t)},skills:{registerProvider:factory=>{provider=factory();}},approval:{request:async()=>decision}};
 const f={models:()=>[],estimate:()=>({estimatedCost:1.8}),submit:async()=>{submits++;return {id:'cgt-example'};}};
 registerSkyForge(ctx,x=>x,f);assert.equal(tools.size,5);const schema=tools.get('skyforge_generate').parameters;
 assert.equal(schema.model.required,true);assert.ok(!Object.hasOwn(schema.prompt,'required'));
 assert.equal((await provider.list())[0].name,'skyforge');assert.match((await provider.get()).content,/skyforge_list_models/);
 const generate=tools.get('skyforge_generate');const args={model:'hyper3d',prompt:'cat'},exec={agent:{},signal:new AbortController().signal};
 await assert.rejects(generate.execute(args,exec),/not authorized/);assert.equal(submits,0);decision='allowed-once';
 assert.deepEqual(JSON.parse(await generate.execute(args,exec)),{id:'cgt-example'});assert.equal(submits,1);
});
test('DSH client bundle registers the SkyForge bundle settings page',async()=>{
 const source=await readFile(new URL('../lib/client.js',import.meta.url),'utf8');const registrations=[];
 vm.runInNewContext(source,{window:{__ModuleLoader__:{load:entry=>registrations.push(entry)}}});
 assert.equal(registrations.length,1);assert.equal(registrations[0].id,'dsh-skyforge');
 const fakeReact={createElement:(type,props)=>({type,props}),useState:initial=>[initial,()=>{}],useEffect:effect=>{effect();}};
 const exports=registrations[0].factory(name=>{if(name==='react')return fakeReact;throw new Error('Unexpected external '+name);});
 assert.deepEqual(Array.from(exports.inject),['slots','remote','remote.credentials']);
 let registered;const ctx={remote:{credentials:{describe:async()=>({ok:true,value:{configured:false,writable:true}})},$on:()=>()=>{}},slots:{inject:(_name,fn)=>fn(),register:(options,component)=>{registered={options,component};}}};
 exports.apply(ctx);assert.equal(registered.options.name,'plugins.bundle.config');assert.equal(registered.options.key,'dsh-skyforge');
 const describeCalls=[];const pageRemote={credentials:{describe:async refs=>{describeCalls.push(refs);return {ok:true,value:{ARK_API_KEY:{configured:true,writable:true,source:'file'}}};}},set:async()=>({ok:true}),unset:async()=>({ok:true}),};
 const pageElement=registered.component({view:'page',remote:pageRemote});pageElement.type(pageElement.props);
 assert.deepEqual(describeCalls,[[ 'ARK_API_KEY' ]]);
});
