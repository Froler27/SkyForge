import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {SkyForge,ArkClient} from '../core/index.js';
import {createSkyForgeTools} from '../core/tools.js';
const jsonOutput={schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]};
const skillUrl=new URL('../../skills/skyforge/SKILL.md',import.meta.url);
const candidate={name:'skyforge',description:'Generate, inspect, preview and process 3D assets with SkyForge.',invocation:{modelInvocable:true,userInvocable:true},provider:'skyforge-bundled',source:'bundled',resourceBase:{kind:'directory',path:fileURLToPath(new URL('.',skillUrl))},rank:600,locator:skillUrl};
export function createSkyForgeForContext(ctx){const client=new ArkClient({apiKeyProvider:async()=>{const hit=await ctx.credentials.resolve('ARK_API_KEY');return hit?.value;}});return new SkyForge({clients:{volcengine:client}});}
export function registerSkyForge(ctx,defineTool,f=createSkyForgeForContext(ctx)){
 ctx.skills.registerProvider(()=>({name:candidate.provider,list:async()=>[candidate],get:async()=>({name:candidate.name,description:candidate.description,invocation:candidate.invocation,provider:candidate.provider,source:candidate.source,resourceBase:candidate.resourceBase,content:(await readFile(skillUrl,'utf8')).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')})}));
 const tools=createSkyForgeTools({forge:f,requestApproval:({exec,toolName,reason})=>{
  if(!exec?.agent)throw new Error('Cannot obtain user approval without an agent');
  return ctx.approval.request({agent:exec.agent,toolName,callId:exec.callId,reason,signal:exec.signal});
 }});
 for(const tool of tools){
  const {execute,...definition}=tool;
  ctx.tools.register(defineTool({...definition,output:jsonOutput,async execute(args,exec){return JSON.stringify(await execute(args,exec));}}));
 }
}
