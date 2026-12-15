import {mkdir,open,readFile,readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {atomicJson} from './config.js';
const ID=/^[A-Za-z0-9_-]{1,64}$/;
export function recoverInterruptedCalls(messages){
 const recovered=[...messages];
 // A durable checkpoint precedes every tool execution. Missing results mean
 // unknown outcome, never permission to execute the old call again.
 for(let i=0;i<recovered.length;i++){
  const message=recovered[i];
  if(message.role!=='assistant'||!message.tool_calls?.length)continue;
  let end=i+1;const seen=new Set();
  while(end<recovered.length&&recovered[end].role==='tool'){seen.add(recovered[end].tool_call_id);end++;}
  const missing=message.tool_calls.filter(call=>!seen.has(call.id)).map(call=>({role:'tool',tool_call_id:call.id,content:JSON.stringify({ok:false,error:'Previous tool execution was interrupted; outcome unknown. Do NOT re-execute or resubmit a paid task. Ask the user to verify provider task history first.'})}));
  recovered.splice(end,0,...missing);i=end+missing.length-1;
 }
 return recovered;
}
export async function openSession(home,{id,identity}={}){
 const resume=id!==undefined;
 id=id??randomUUID();
 if(typeof id!=='string'||!ID.test(id))throw new Error('Invalid session ID');
 const folder=join(home,'sessions');await mkdir(folder,{recursive:true,mode:0o700});
 const file=join(folder,id+'.json'),lock=file+'.lock';
 let handle;
 try{handle=await open(lock,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw new Error('Session is locked by another process or a crashed run: '+lock+'. Close the other process before manually removing a stale lock.');throw e;}
 try{
  await handle.writeFile(String(process.pid));
  let state;
  if(resume){
   state=JSON.parse(await readFile(file,'utf8'));
   if(state.version!==1||state.id!==id||!Array.isArray(state.messages))throw new Error('Invalid session file');
   if(state.identity?.endpoint!==identity?.endpoint||state.identity?.model!==identity?.model)throw new Error('Session belongs to a different model or endpoint; start a new session to avoid sending old history to a new provider.');
   state.messages=recoverInterruptedCalls(state.messages);
  }else state={version:1,id,identity,createdAt:new Date().toISOString(),messages:[]};
  let closed=false;
  const save=async messages=>{if(closed)throw new Error('Session is closed');state={...state,messages,updatedAt:new Date().toISOString()};await atomicJson(file,state);};
  await save(state.messages);
  return {id,file,get messages(){return state.messages;},save,async close(){if(closed)return;closed=true;try{await handle.close();}finally{await rm(lock,{force:true});}}};
 }catch(e){try{await handle.close();}finally{await rm(lock,{force:true});}throw e;}
}
export async function listSessions(home){
 const folder=join(home,'sessions');let names;
 try{names=await readdir(folder);}catch(e){if(e.code==='ENOENT')return [];throw e;}
 const sessions=[];
 for(const name of names.filter(n=>n.endsWith('.json'))){
  try{const s=JSON.parse(await readFile(join(folder,name),'utf8'));if(s.version===1)sessions.push({id:s.id,model:s.identity?.model,createdAt:s.createdAt,updatedAt:s.updatedAt,messages:s.messages?.length});}catch{}
 }
 return sessions.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
