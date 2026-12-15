import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ChatCompletionProvider,completionEndpoint,SkyForgeAgent,toolSchemas,parseToolArguments,openSession,listSessions,createSkyForgeTools,saveConfig,readConfig,resolveConfig} from '../src/agent/index.js';
import {SkyForge,ArkClient} from '../src/core/index.js';
const identity={endpoint:'https://example.com/v1/chat/completions',model:'fake-llm'};
const call=(name,args={},id='call-1')=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
const message=(calls,reasoning='reasoning')=>({role:'assistant',content:null,reasoning_content:reasoning,tool_calls:calls});
const final=(text='done')=>({role:'assistant',content:text});
const response=m=>Response.json({choices:[{message:m,finish_reason:m.tool_calls?'tool_calls':'stop'}]});
const memorySession=()=>({messages:[],async save(m){this.messages=m;}});
test('generic Chat Completions provider validates endpoint and uses configured model and credentials',async()=>{
 assert.equal(completionEndpoint('https://example.com/api/v3/'),'https://example.com/api/v3/chat/completions');
 assert.equal(completionEndpoint('http://localhost:11434/v1'),'http://localhost:11434/v1/chat/completions');
 assert.throws(()=>completionEndpoint('http://example.com/v1'),/HTTPS/);
 assert.throws(()=>completionEndpoint('https://key@example.com/v1'),/credentials/);
 let request;
 const p=new ChatCompletionProvider({baseURL:'https://example.com/v1',model:'custom-model',apiKey:'test-secret',fetchImpl:async(url,init)=>{request={url,...init};return response(message([call('skyforge_list_models')]));}});
 const result=await p.complete({messages:[{role:'user',content:'hello'}],tools:[]});
 assert.equal(JSON.parse(request.body).model,'custom-model');
 assert.equal(request.headers.Authorization,'Bearer test-secret');assert.equal(request.redirect,'error');
 assert.equal(result.reasoning_content,'reasoning');assert.equal(result.tool_calls[0].id,'call-1');
});
test('native catalog converts to strict argument schemas with no DSH dependency',()=>{
 const tools=createSkyForgeTools(),schemas=toolSchemas(tools);
 assert.equal(tools.length,12);
 const generate=tools.find(t=>t.name==='skyforge_generate');
 const schema=schemas.find(t=>t.function.name==='skyforge_generate').function.parameters;
 assert.deepEqual(schema.required,['model']);
 assert.equal(schema.properties.images.items.type,'string');
 assert.equal(schema.additionalProperties,false);
 assert.throws(()=>parseToolArguments(generate,'{"model":"hyper3d","unexpected":true}'),/Unknown/);
 assert.throws(()=>parseToolArguments(generate,'{"images":[1]}'),/Invalid string/);
 assert.throws(()=>parseToolArguments(generate,'{}'),/Missing/);
});
test('agent performs real shared catalog dispatch, preserves reasoning and does not duplicate paid submits',async()=>{
 const posts=[],requests=[],approvals=[],session=memorySession();
 const forge=new SkyForge({clients:{volcengine:new ArkClient({apiKey:'fake-ark-secret',fetchImpl:async(_url,init)=>{posts.push(init);return Response.json({id:'cgt-test'});}})}});
 const tools=createSkyForgeTools({forge,requestApproval:async req=>{approvals.push(req.toolName);return 'allowed-once';}});
 const args={model:'hyper3d',prompt:'a chair'};
 const replies=[message([call('skyforge_estimate_cost',args)]),message([call('skyforge_generate',args,'call-2'),call('skyforge_generate',args,'call-3')]),final('asset pending')];
 const provider=new ChatCompletionProvider({baseURL:'https://example.com/v1',model:'fake-llm',fetchImpl:async(_url,init)=>{requests.push(JSON.parse(init.body));return response(replies.shift());}});
 const agent=new SkyForgeAgent({provider,tools,session});
 assert.equal((await agent.runTurn('make a chair')).text,'asset pending');
 assert.deepEqual(approvals,['skyforge_generate']);
 assert.equal(posts.length,1);
 assert.equal(requests[1].messages[2].reasoning_content,'reasoning');
 assert.match(requests[2].messages.at(-2).content,/cgt-test/);
 assert.match(requests[2].messages.at(-1).content,/Only one paid/);
});
test('denied approval and invalid tool arguments never create a paid task',async()=>{
 let posts=0,approvals=0;
 const forge=new SkyForge({clients:{volcengine:new ArkClient({apiKey:'fake',fetchImpl:async()=>{posts++;return Response.json({id:'cgt-bad'});}})}});
 const tools=createSkyForgeTools({forge,requestApproval:async()=>{approvals++;return 'denied';}});
 const replies=[message([call('skyforge_generate',{model:'hyper3d',prompt:'chair'}),call('skyforge_generate',{model:7},'invalid')]),final()];
 const session=memorySession();
 const agent=new SkyForgeAgent({provider:{complete:async()=>replies.shift()},tools,session});
 await agent.runTurn('make chair');
 assert.equal(posts,0);assert.equal(approvals,1);
 assert.match(session.messages[2].content,/not authorized/);
 assert.match(session.messages[3].content,/Invalid string/);
});
test('tool outputs redact keys and signed download URLs',async()=>{
 const tool={name:'result',description:'result',parameters:{},execute:async()=>({file_url:'https://example.com/a?sig=123',text:'credential my-secret-key'})};
 const session=memorySession(),replies=[message([call('result')]),final()];
 await new SkyForgeAgent({provider:{complete:async()=>replies.shift()},tools:[tool],session,secrets:['my-secret-key']}).runTurn('test');
 assert.doesNotMatch(session.messages[2].content,/sig=123|my-secret-key/);
 assert.match(session.messages[2].content,/REDACTED/);
});
test('session checkpoints recover interrupted calls without re-execution, lock and pin provider identity',async()=>{
 const home=await mkdtemp(join(tmpdir(),'skyforge-session-'));
 try{
  const s=await openSession(home,{identity});
  await s.save([{role:'user',content:'make asset'},message([call('skyforge_generate',{model:'hyper3d',prompt:'chair'})])]);
  await assert.rejects(openSession(home,{id:s.id,identity}),/locked/);
  await s.close();
  await assert.rejects(openSession(home,{id:s.id,identity:{...identity,model:'another'}}),/different model/);
  const resumed=await openSession(home,{id:s.id,identity});
  assert.match(resumed.messages.at(-1).content,/outcome unknown/);
  assert.equal(resumed.messages.at(-1).role,'tool');
  assert.equal((await listSessions(home))[0].id,s.id);
  await resumed.close();
 }finally{await rm(home,{recursive:true,force:true});}
});
test('persistent configuration stores only non-secret settings and env override works',async()=>{
 const home=await mkdtemp(join(tmpdir(),'skyforge-config-'));
 try{
  await saveConfig(home,{baseURL:'https://example.com/v1',model:'some-model',keyEnv:'CUSTOM_LLM_KEY',apiKey:'ignored-secret'});
  const raw=await readFile(join(home,'config.json'),'utf8');
  assert.doesNotMatch(raw,/ignored-secret/);
  const resolved=resolveConfig(await readConfig(home),{CUSTOM_LLM_KEY:'actual-secret',SKYFORGE_LLM_MODEL:'overridden'});
  assert.equal(resolved.apiKey,'actual-secret');assert.equal(resolved.model,'overridden');
 }finally{await rm(home,{recursive:true,force:true});}
});
test('standalone CLI works against local mock LLM and resumes a persisted session without DSH',async()=>{
 const home=await mkdtemp(join(tmpdir(),'skyforge-cli-')),requests=[];
 const server=createServer(async(req,res)=>{
  let body='';for await(const c of req)body+=c;
  requests.push(JSON.parse(body));
  const last=requests.at(-1).messages.at(-1);
  const m=last.role==='tool'?final('mock response'):message([call('skyforge_list_models')]);
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:m,finish_reason:m.tool_calls?'tool_calls':'stop'}]}));
 });
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const env={...process.env,SKYFORGE_HOME:home,SKYFORGE_LLM_BASE_URL:'http://127.0.0.1:'+server.address().port+'/v1',SKYFORGE_LLM_MODEL:'mock-llm',SKYFORGE_LLM_KEY_ENV:''};
  const run=args=>new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,[fileURLToPath(new URL('../src/cli.js',import.meta.url)),...args],{env,stdio:['ignore','pipe','pipe']});
   let out='',err='';child.stdout.on('data',c=>out+=c);child.stderr.on('data',c=>err+=c);
   child.on('error',reject);child.on('close',code=>code===0?resolve({out,err}):reject(new Error(err)));
  });
  const first=await run(['agent','--prompt','what models?']);
  assert.match(first.out,/mock response/);
  const id=first.err.match(/Session: ([\w-]+)/)[1];
  assert.match(requests[1].messages.at(-1).content,/hyper3d/);
  const second=await run(['agent','--session',id,'--prompt','again']);
  assert.match(second.out,/mock response/);
  assert.equal(requests[2].messages.filter(m=>m.role==='user').length,2);
 }finally{await new Promise(r=>server.close(r));await rm(home,{recursive:true,force:true});}
});
