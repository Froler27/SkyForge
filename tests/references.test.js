import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {SkyForge,ArkClient,defaultRegistry} from '../src/core/index.js';
import {registerSkyForge} from '../src/dsh/register.js';
import {viewSheetPlan,prepareViewSheet,blenderInfo} from '../src/core/blender.js';
const front='https://example.com/front.png',back='https://example.com/back.png',left='https://example.com/left.png',right='https://example.com/right.png',top='https://example.com/top.png';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const urls=payload=>payload.content.filter(c=>c.type==='image_url').map(c=>c.image_url.url);
test('named views normalize into Hitem3D masks independent of insertion order',()=>{
 const h=defaultRegistry().get('hitem3d');
 const three=h.build({right,front,left});
 assert.match(three.content[0].text,/--multi_images_bit 1011$/);
 assert.deepEqual(urls(three),[front,left,right]);
 const four=h.build({right,left,front,back});
 assert.match(four.content[0].text,/--multi_images_bit 1111$/);
 assert.deepEqual(urls(four),[front,back,left,right]);
 assert.throws(()=>h.build({front,top}),/Unsupported named view/);
 assert.throws(()=>h.build({front,images:[left]}),/not both/);
 assert.throws(()=>h.build({front,views:'1000'}),/not both/);
});
test('Hyper3D sends all five views and Seed3D never silently drops extra views',()=>{
 const registry=defaultRegistry(),h=registry.get('hyper3d');
 const payload=h.build({top,right,left,back,front});
 assert.deepEqual(urls(payload),[front,back,left,right,top]);
 assert.doesNotMatch(payload.content[0].text,/multi_images_bit/);
 assert.throws(()=>registry.get('seed3d').build({front,left}),/image count/);
 assert.throws(()=>h.build({images:Array(6).fill(front)}),/image count/);
 assert.throws(()=>h.build({images:['data:image/webp;base64,AAAA']}),/inline image format/);
 assert.throws(()=>h.build({images:[front],views:'1000'}),/only by Hitem3D/);
});
test('estimate is offline even if local file does not exist; unsupported formats fail before submit',()=>{
 const f=new SkyForge(),missing=join(tmpdir(),'skyforge-does-not-exist.png');
 assert.equal(f.estimate('hyper3d',{front:missing,left,top}).estimatedCost,1.8);
 assert.throws(()=>f.estimate('hitem3d',{front:missing,left}),/HTTPS/);
 assert.throws(()=>f.estimate('hyper3d',{front:join(tmpdir(),'example.webp')}),/convert/);
 assert.throws(()=>f.estimate('hyper3d',{front:'relative.png'}),/absolute local/);
});
test('local references are converted only at submit, and sent in a single POST',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'skyforge-references-'));
 try{
  const file=join(dir,'front.png');await writeFile(file,png);
  const requests=[];
  const f=new SkyForge({clients:{volcengine:new ArkClient({apiKey:'fake',fetchImpl:async(_url,init)=>{requests.push(init);return Response.json({id:'cgt-test'});}})}});
  assert.equal(f.estimate('hyper3d',{front:file,left,top}).estimatedCost,1.8);
  assert.equal(requests.length,0);
  assert.equal((await f.submit('hyper3d',{top,front:file,left})).id,'cgt-test');
  assert.equal(requests.length,1);
  assert.deepEqual(urls(JSON.parse(requests[0].body)),['data:image/png;base64,'+png.toString('base64'),left,top]);
  await writeFile(file,'not an image');
  await assert.rejects(f.submit('hyper3d',{front:file,left}),/does not match/);
  assert.equal(requests.length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('native approval precedes local file reads; denial creates no task and reveals no Base64',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'skyforge-approval-'));
 try{
  const file=join(dir,'front.png'),calls=[],tools=new Map();
  let decision='denied',reason;
  const f=new SkyForge({clients:{volcengine:new ArkClient({apiKey:'fake',fetchImpl:async(_url,req)=>{calls.push(req);return Response.json({id:'cgt-test'});}})}});
  const ctx={tools:{register:t=>tools.set(t.name,t)},skills:{registerProvider:()=>{}},approval:{request:async req=>{reason=req.reason;if(decision==='allowed-once')await writeFile(file,png);return decision;}}};
  registerSkyForge(ctx,x=>x,f);
  const exec={agent:{},signal:new AbortController().signal},args={model:'hyper3d',front:file,left,top};
  assert.equal(JSON.parse(await tools.get('skyforge_estimate_cost').execute(args,exec)).estimatedCost,1.8);
  await assert.rejects(tools.get('skyforge_generate').execute(args,exec),/not authorized/);
  await assert.rejects(stat(file),/ENOENT/);
  assert.equal(calls.length,0);
  assert.ok(reason.includes(file));assert.doesNotMatch(reason,/base64/);
  decision='allowed-once';
  const result=JSON.parse(await tools.get('skyforge_generate').execute(args,exec));
  assert.equal(result.id,'cgt-test');assert.equal(calls.length,1);
  assert.doesNotMatch(JSON.stringify(result),/base64/);
  await assert.rejects(tools.get('skyforge_generate').execute({model:'hyper3d',front:'data:image/png;base64,AAAA'},exec),/not inline/);
  assert.equal(calls.length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('sheet layouts must be rectangular, explicit and unique',()=>{
 const path=join(tmpdir(),'sheet.webp');
 assert.deepEqual(viewSheetPlan(path,'front,back;left,right').layout,[['front','back'],['left','right']]);
 assert.throws(()=>viewSheetPlan(path,'front,back;left'),/rectangular/);
 assert.throws(()=>viewSheetPlan(path,'front,front'),/unique/);
 assert.throws(()=>viewSheetPlan(path,'skip'),/unique/);
 assert.throws(()=>viewSheetPlan(path,'front','relative'),/absolute/);
});
test('Blender sheet splitting produces PNG views without overwriting existing directories',async t=>{
 try{await blenderInfo();}catch{t.skip('Blender unavailable');return;}
 const dir=await mkdtemp(join(tmpdir(),'skyforge-sheet-'));
 try{
  // Real 4x2 PNG with distinct left/right cells generated by a minimal PNG encoder.
  const {deflateSync}=await import('node:zlib');
  function chunk(type,data){const body=Buffer.concat([Buffer.from(type),data]);let crc=0xffffffff;for(const byte of body){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}const n=Buffer.alloc(4),c=Buffer.alloc(4);n.writeUInt32BE(data.length);c.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([n,body,c]);}
  const header=Buffer.alloc(13);header.writeUInt32BE(4);header.writeUInt32BE(2,4);header[8]=8;header[9]=6;
  const row=Buffer.from([0,255,0,0,255,255,0,0,255,0,0,255,255,0,0,255,255]);
  const image=Buffer.concat([png.subarray(0,8),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.concat([row,row]))),chunk('IEND',Buffer.alloc(0))]);
  const input=join(dir,'sheet.png');await writeFile(input,image);
  const result=await prepareViewSheet(input,{layout:'front,right'});
  assert.deepEqual(Object.keys(result.referenceViews),['front','right']);
  const a=await readFile(result.referenceViews.front),b=await readFile(result.referenceViews.right);
  assert.equal(a.readUInt32BE(16),2);assert.equal(a.readUInt32BE(20),2);
  assert.equal(b.readUInt32BE(16),2);assert.notDeepEqual(a,b);
  await assert.rejects(prepareViewSheet(input,{layout:'front,right'}),/EEXIST/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
