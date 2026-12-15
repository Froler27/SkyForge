import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {SkyForge,ArkClient,downloadAsset,defaultOutputDirectory} from '../core/index.js';
import {blenderInfo,inspectBlenderAsset,renderBlenderViews,exportBlenderGlb,runBlenderPython,prepareViewSheet,viewSheetPlan} from '../core/blender.js';
const str=(description,required=false)=>({type:'string',description,...(required?{required:true}:{})});
const namedViews=Object.fromEntries(['front','back','left','right','top'].map(view=>[view,str(view+' reference: absolute DSH Host image path or HTTPS URL')]));
const opts={...namedViews,model:str('Model ID from skyforge_list_models',true),prompt:str('English prompt, Hyper3D only'),images:{type:'array',items:{type:'string'},description:'Reference images as absolute DSH Host paths or HTTPS URLs; use named views instead of this array for multi-view'},views:str('Legacy Hitem3D four-bit front/back/left/right mask; not needed with named views'),format:str('Output format, default glb'),resolution:str('Hitem3D: 1536 or 1536pro'),detail:str('low, medium, high'),geometryOnly:{type:'boolean'}};
const jsonOutput={schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]};
const skillUrl=new URL('../../skills/skyforge/SKILL.md',import.meta.url);
const candidate={name:'skyforge',description:'Generate, inspect, preview and process 3D assets with SkyForge.',invocation:{modelInvocable:true,userInvocable:true},provider:'skyforge-bundled',source:'bundled',resourceBase:{kind:'directory',path:fileURLToPath(new URL('.',skillUrl))},rank:600,locator:skillUrl};
async function approve(ctx,exec,toolName,reason){
 if(!exec?.agent)throw new Error('Cannot obtain user approval without an agent');
 const decision=await ctx.approval.request({agent:exec.agent,toolName,callId:exec.callId,reason,signal:exec.signal});
 if(decision!=='allowed-once')throw new Error('Operation not authorized: '+decision);
}
export function createSkyForgeForContext(ctx){const client=new ArkClient({apiKeyProvider:async()=>{const hit=await ctx.credentials.resolve('ARK_API_KEY');return hit?.value;}});return new SkyForge({clients:{volcengine:client}});}
export function registerSkyForge(ctx,defineTool,f=createSkyForgeForContext(ctx)){
 ctx.skills.registerProvider(()=>({name:candidate.provider,list:async()=>[candidate],get:async()=>({name:candidate.name,description:candidate.description,invocation:candidate.invocation,provider:candidate.provider,source:candidate.source,resourceBase:candidate.resourceBase,content:(await readFile(skillUrl,'utf8')).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')})}));
 const tool=(name,description,parameters,fn)=>ctx.tools.register(defineTool({name,description,parameters,output:jsonOutput,async execute(args,exec){return JSON.stringify(await fn(args,exec));}}));
 tool('skyforge_list_models','List supported 3D generation models and prices',{},()=>f.models());
 tool('skyforge_estimate_cost','Validate reference types, view count and estimated CNY cost without reading local files or calling Ark',opts,({model,...input})=>{const plan=f.referencePlan(model,input);if(plan.sources.some(s=>s.kind==='inline'))throw new Error('Use absolute file paths or HTTPS URLs, not inline data in DSH');return f.estimate(model,input);});
 tool('skyforge_generate','Create one paid 3D generation task after native one-shot approval. Returns ID; never silently retry.',opts,async({model,...input},exec)=>{
  const plan=f.referencePlan(model,input);
  if(plan.sources.some(s=>s.kind==='inline'))throw new Error('Use absolute file paths or HTTPS URLs, not inline data in DSH');
  const quote=f.estimate(model,input);
  const visibleSources=plan.sources.map((s,i)=>{
   const url=s.kind==='url'?new URL(s.source):null;
   return (s.view||'image '+(i+1))+': '+(url?url.origin+url.pathname+(url.search?' (signed/query parameters hidden)':''):s.source);
  });
  await approve(ctx,exec,'skyforge_generate','Submit one '+model+' 3D generation to configured provider; estimated CNY '+quote.estimatedCost+'. Output '+(input.format||'glb')+'. Local image bytes and reference URLs below will be sent only after approval.\n'+visibleSources.join('\n')+(input.prompt?'\nPrompt: '+input.prompt:''));
  return f.submit(model,input,{signal:exec.signal});
 });
 tool('skyforge_prepare_views','Locally split an equal-cell reference sheet or convert a single image to PNG with Blender. No provider call; new output directory only.',{inputPath:str('Absolute local image path',true),layout:str('Rows top-to-bottom separated by semicolon, columns left-to-right by comma. Use front/back/left/right/top or skip; e.g. front,back;left,right. Single view converts one image.',true),outputDirectory:str('Optional absolute new output directory')},async({inputPath,layout,outputDirectory},exec)=>{
  const plan=viewSheetPlan(inputPath,layout,outputDirectory);
  await approve(ctx,exec,'skyforge_prepare_views','Use Blender to read this image and write PNG crops locally. No cloud upload. Input: '+inputPath+'\nLayout: '+layout+'\nNew directory: '+plan.outputDirectory);
  return prepareViewSheet(inputPath,{layout,outputDirectory,signal:exec.signal});
 });
 tool('skyforge_task_status','Query an existing generation task without creating another',{id:str('Existing Ark task ID',true)},({id},exec)=>f.status(id,{signal:exec.signal}));
 tool('skyforge_download','Download completed model to the default SkyForgeAssets folder or SKYFORGE_OUTPUT_DIR. Never overwrites existing files.',{id:str('Existing Ark task ID',true)},async({id},exec)=>downloadAsset(await f.status(id,{signal:exec.signal}),defaultOutputDirectory(),{signal:exec.signal}));
 tool('skyforge_blender_info','Detect Blender and return its executable path and version. Read-only.',{},()=>blenderInfo());
 tool('skyforge_blender_inspect','Import a local GLB/glTF in Blender and inspect geometry, dimensions, materials, textures and animation actions.',{inputPath:str('Absolute local path to a GLB or glTF file',true)},async({inputPath},exec)=>{
  await approve(ctx,exec,'skyforge_blender_inspect','Launch Blender in background to read and inspect this local asset: '+inputPath);
  return inspectBlenderAsset(inputPath,{signal:exec.signal});
 });
 tool('skyforge_blender_render_views','Render front, back, left and right PNG views of a local GLB/glTF using Blender Cycles. Creates a new output folder and never overwrites.',{inputPath:str('Absolute local GLB/glTF path',true),outputDirectory:str('Optional new output directory'),resolution:{type:'integer',description:'Square render resolution, 256–4096; default 1024'},samples:{type:'integer',description:'Cycles samples, 8–256; default 32'}},async({inputPath,outputDirectory,resolution=1024,samples=32},exec)=>{
  await approve(ctx,exec,'skyforge_blender_render_views','Run Blender Cycles four-view render. Input: '+inputPath+'. Output folder: '+(outputDirectory||'sibling <asset>-views')+'. Resolution: '+resolution+'; samples: '+samples+'.');
  return renderBlenderViews(inputPath,{outputDirectory,resolution,samples,signal:exec.signal});
 });
 tool('skyforge_blender_export_glb','Re-import a local GLB/glTF, optionally apply a Decimate modifier, and export a new GLB without overwriting.',{inputPath:str('Absolute source GLB/glTF path',true),outputPath:str('Absolute new GLB output path',true),decimateRatio:{type:'number',description:'Optional polygon ratio from 0.1 to 1; default 1 keeps geometry unchanged'}},async({inputPath,outputPath,decimateRatio=1},exec)=>{
  await approve(ctx,exec,'skyforge_blender_export_glb','Run Blender to export a new GLB. Input: '+inputPath+'. Output: '+outputPath+'. Decimate ratio: '+decimateRatio+'.');
  return exportBlenderGlb(inputPath,outputPath,{decimateRatio,signal:exec.signal});
 });
 tool('skyforge_blender_run_python','Run a supplied Blender Python script in background mode. This is arbitrary local code execution; the full script and SHA-256 are shown for one-shot approval.',{script:{type:'string',description:'Blender Python source, maximum 8000 characters',maxLength:8000,required:true},timeoutSeconds:{type:'integer',description:'Execution timeout, 10–600 seconds; default 120'}},async({script,timeoutSeconds=120},exec)=>{
  const hash=createHash('sha256').update(script).digest('hex');
  await approve(ctx,exec,'skyforge_blender_run_python','Execute arbitrary Blender Python locally. This script can read and write local files. SHA-256: '+hash+'. Full script:\n'+script);
  return runBlenderPython(script,{timeoutSeconds,signal:exec.signal});
 });
}
