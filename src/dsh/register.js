import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {SkyForge,ArkClient,downloadAsset,defaultOutputDirectory} from '../core/index.js';
const str=(description,required=false)=>({type:'string',description,...(required?{required:true}:{})});
const opts={model:str('Model ID from skyforge_list_models',true),prompt:str('English prompt, Hyper3D only'),images:{type:'array',items:{type:'string'},description:'HTTPS reference image URLs; no local paths or data URIs in native tool'},views:str('Hitem3D four-bit front/back/left/right mask'),format:str('Output format, default glb'),resolution:str('Hitem3D: 1536 or 1536pro'),detail:str('low, medium, high'),geometryOnly:{type:'boolean'}};
const jsonOutput={schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]};
const skillUrl=new URL('../../skills/skyforge/SKILL.md',import.meta.url);
const candidate={name:'skyforge',description:'Generate 3D assets with SkyForge native tools or CLI.',invocation:{modelInvocable:true,userInvocable:true},provider:'skyforge-bundled',source:'bundled',resourceBase:{kind:'directory',path:fileURLToPath(new URL('.',skillUrl))},rank:600,locator:skillUrl};
export function createSkyForgeForContext(ctx){const client=new ArkClient({apiKeyProvider:async()=>{const hit=await ctx.credentials.resolve('ARK_API_KEY');return hit?.value;}});return new SkyForge({clients:{volcengine:client}});}
export function registerSkyForge(ctx,defineTool,f=createSkyForgeForContext(ctx)){
 ctx.skills.registerProvider(()=>({name:candidate.provider,list:async()=>[candidate],get:async()=>({name:candidate.name,description:candidate.description,invocation:candidate.invocation,provider:candidate.provider,source:candidate.source,resourceBase:candidate.resourceBase,content:(await readFile(skillUrl,'utf8')).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')})}));
 const tool=(name,description,parameters,fn)=>ctx.tools.register(defineTool({name,description,parameters,output:jsonOutput,async execute(args,exec){return JSON.stringify(await fn(args,exec));}}));
 tool('skyforge_list_models','List supported 3D generation models and prices',{},()=>f.models());
 tool('skyforge_estimate_cost','Validate a proposed generation and estimate CNY cost without calling Ark',opts,({model,...input})=>f.estimate(model,input));
 tool('skyforge_generate','Create one paid 3D generation task after native one-shot approval. Returns ID; never silently retry.',opts,async({model,...input},exec)=>{
   for(const url of input.images||[])if(!url.startsWith('https://'))throw new Error('Native tool accepts HTTPS URLs only');
   const quote=f.estimate(model,input);if(!exec.agent)throw new Error('Cannot obtain user approval without an agent');
   const decision=await ctx.approval.request({agent:exec.agent,toolName:'skyforge_generate',callId:exec.callId,reason:'Submit one '+model+' 3D generation; estimated CNY '+quote.estimatedCost+'. Reference image URLs will be sent to Volcengine Ark.',signal:exec.signal});
   if(decision!=='allowed-once')throw new Error('Generation not authorized: '+decision);return f.submit(model,input,{signal:exec.signal});
 });
 tool('skyforge_task_status','Query an existing generation task without creating another',{id:str('Existing Ark task ID',true)},({id},exec)=>f.status(id,{signal:exec.signal}));
 tool('skyforge_download','Download completed model to the default SkyForgeAssets folder or SKYFORGE_OUTPUT_DIR. Never overwrites existing files.',{id:str('Existing Ark task ID',true)},async({id},exec)=>downloadAsset(await f.status(id,{signal:exec.signal}),defaultOutputDirectory(),{signal:exec.signal}));
}
