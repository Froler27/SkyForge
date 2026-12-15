import {readFile,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {completionEndpoint} from './provider.js';
export function skyforgeHome(env=process.env){return resolve(env.SKYFORGE_HOME||join(homedir(),'.skyforge'));}
export async function atomicJson(file,value){
 await mkdir(dirname(file),{recursive:true,mode:0o700});
 const temp=file+'.'+randomUUID()+'.tmp';
 try{await writeFile(temp,JSON.stringify(value,null,2)+'\n',{encoding:'utf8',mode:0o600,flag:'wx'});await rename(temp,file);}
 finally{await rm(temp,{force:true});}
}
export async function readConfig(home=skyforgeHome()){
 try{const value=JSON.parse(await readFile(join(home,'config.json'),'utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid SkyForge configuration');return value;}
 catch(e){if(e.code==='ENOENT')return {};throw e;}
}
export async function saveConfig(home,patch){
 const current=await readConfig(home);
 const config={baseURL:patch.baseURL??current.baseURL,model:patch.model??current.model,keyEnv:patch.keyEnv??current.keyEnv??'SKYFORGE_LLM_API_KEY'};
 if(config.baseURL)completionEndpoint(config.baseURL);
 if(config.keyEnv!==''&&!/^[A-Za-z_][A-Za-z0-9_]*$/.test(config.keyEnv))throw new Error('key-env must be an environment variable name, or empty for no credentials');
 if(config.model!==undefined&&(typeof config.model!=='string'||!config.model.trim()))throw new Error('Invalid LLM model ID');
 await atomicJson(join(home,'config.json'),config);
 return config;
}
export function resolveConfig(config={},env=process.env,override={}){
 const baseURL=override.baseURL??env.SKYFORGE_LLM_BASE_URL??config.baseURL;
 const model=override.model??env.SKYFORGE_LLM_MODEL??config.model;
 const keyEnv=override.keyEnv??env.SKYFORGE_LLM_KEY_ENV??config.keyEnv??'SKYFORGE_LLM_API_KEY';
 if(typeof keyEnv!=='string'||(keyEnv!==''&&!/^[A-Za-z_][A-Za-z0-9_]*$/.test(keyEnv)))throw new Error('Invalid LLM key environment variable name');
 return {baseURL,model,keyEnv,apiKey:keyEnv?env[keyEnv]:undefined};
}
