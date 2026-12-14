#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {SkyForge,localImage,downloadAsset} from './core/index.js';
const f=new SkyForge();
async function main(){
 const [command,...args]=process.argv.slice(2);
 if(!command||command==='help'||command==='--help'){console.log('skyforge models | estimate | submit | status | wait | download\nOptions: --model hyper3d --prompt text --image path-or-https-url (repeatable) --views 1111 --format glb --resolution 1536 --geometry-only --id cgt-... --output skyforge-output --yes');return;}
 const {values:v}=parseArgs({args,options:{model:{type:'string'},prompt:{type:'string'},image:{type:'string',multiple:true},views:{type:'string'},format:{type:'string'},resolution:{type:'string'},detail:{type:'string'},'geometry-only':{type:'boolean'},id:{type:'string'},output:{type:'string'},yes:{type:'boolean'}}});
 if(command==='models')return f.models();
 if(command==='status')return f.status(v.id);
 if(command==='wait')return f.wait(v.id);
 if(command==='download')return downloadAsset(await f.status(v.id),v.output||'skyforge-output');
 if(!['estimate','submit'].includes(command))throw new Error('Unknown command');
 const images=await Promise.all((v.image||[]).map(x=>x.startsWith('https://')?x:localImage(x)));
 const input={images,prompt:v.prompt,views:v.views,format:v.format,resolution:v.resolution,detail:v.detail,geometryOnly:v['geometry-only']};
 const estimate=f.estimate(v.model,input);
 if(command==='estimate')return estimate;
 if(!v.yes)throw new Error('Paid task not submitted. Estimated CNY '+estimate.estimatedCost+'; rerun with --yes to explicitly authorize charging and reference image transfer.');
 return f.submit(v.model,input);
}
try{const result=await main();if(result!==undefined)console.log(JSON.stringify(result,null,2));}catch(e){console.error(e.message);process.exitCode=1;}
