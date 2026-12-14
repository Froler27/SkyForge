import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BLENDER_SCRIPT_SOURCES} from '../src/core/blender.js';
const directory=await mkdtemp(join(tmpdir(),'skyforge-python-check-'));
try{
 const files=[];
 for(const [name,source] of Object.entries(BLENDER_SCRIPT_SOURCES)){
  const file=join(directory,name+'.py');
  await writeFile(file,source,'utf8');
  files.push(file);
 }
 const python=process.env.PYTHON||'python3';
 const result=spawnSync(python,['-c','import ast,sys; [ast.parse(open(p, encoding="utf-8").read(), filename=p) for p in sys.argv[1:]]',...files],{encoding:'utf8',timeout:15000});
 if(result.error)throw result.error;
 if(result.status!==0)throw new Error('Blender Python syntax validation failed:\n'+(result.stderr||result.stdout));
 console.log('Validated Python syntax for '+files.length+' Blender automation scripts.');
}finally{await rm(directory,{recursive:true,force:true});}
