#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {SkyForge,downloadAsset} from './core/index.js';
import {resolve} from 'node:path';
import {prepareViewSheet} from './core/blender.js';
import {agentCommand} from './agent/cli.js';
const f=new SkyForge();
async function main(){
 const [command,...args]=process.argv.slice(2);
 if(!command||command==='help'||command==='--help'){console.log('skyforge agent | config | sessions | models | estimate | submit | status | wait | download | prepare-views\nAgent: skyforge config --base-url URL --llm-model ID [--key-env ENV or --no-auth]; skyforge agent [--session ID] [--prompt TEXT]\nOptions: --model hyper3d --prompt text --image path-or-https-url (repeatable) --front path --back path --left path --right path --top path (or --image and --views 1111) --layout front,right,top --input path --format glb --resolution 1536 --geometry-only --id cgt-... --output skyforge-output --yes');return;}
 if(['agent','config','sessions'].includes(command))return agentCommand(command,args);
 const {values:v}=parseArgs({args,options:{front:{type:'string'},back:{type:'string'},left:{type:'string'},right:{type:'string'},top:{type:'string'},layout:{type:'string'},input:{type:'string'},model:{type:'string'},prompt:{type:'string'},image:{type:'string',multiple:true},views:{type:'string'},format:{type:'string'},resolution:{type:'string'},detail:{type:'string'},'geometry-only':{type:'boolean'},id:{type:'string'},output:{type:'string'},yes:{type:'boolean'}}});
 if(command==='prepare-views'){if(!v.input||!v.layout)throw new Error('prepare-views requires --input and --layout');return prepareViewSheet(resolve(v.input),{layout:v.layout,outputDirectory:v.output?resolve(v.output):undefined});}
 if(command==='models')return f.models();
 if(command==='status')return f.status(v.id);
 if(command==='wait')return f.wait(v.id);
 if(command==='download')return downloadAsset(await f.status(v.id),v.output||'skyforge-output');
 if(!['estimate','submit'].includes(command))throw new Error('Unknown command');
 const source=x=>x.startsWith('https://')?x:resolve(x);
 const images=(v.image||[]).map(source);
 const named=Object.fromEntries(['front','back','left','right','top'].filter(view=>v[view]!==undefined).map(view=>[view,source(v[view])]));
 const input={...named,images,prompt:v.prompt,views:v.views,format:v.format,resolution:v.resolution,detail:v.detail,geometryOnly:v['geometry-only']};
 const estimate=f.estimate(v.model,input);
 if(command==='estimate')return estimate;
 if(!v.yes)throw new Error('Paid task not submitted. Estimated CNY '+estimate.estimatedCost+'; rerun with --yes to explicitly authorize charging and reference image transfer.');
 return f.submit(v.model,input);
}
try{const result=await main();if(result!==undefined)console.log(JSON.stringify(result,null,2));}catch(e){console.error(e.message);process.exitCode=1;}
