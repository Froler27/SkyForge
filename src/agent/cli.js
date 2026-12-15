import {parseArgs} from 'node:util';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout,stderr} from 'node:process';
import {createSkyForgeTools} from '../core/tools.js';
import {ChatCompletionProvider} from './provider.js';
import {skyforgeHome,readConfig,saveConfig,resolveConfig} from './config.js';
import {openSession,listSessions} from './session.js';
import {SkyForgeAgent} from './runtime.js';

const terminalText=value=>String(value).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'?');
export async function agentCommand(command,args){
 const {values:v}=parseArgs({args,options:{'base-url':{type:'string'},'llm-model':{type:'string'},'key-env':{type:'string'},'no-auth':{type:'boolean'},session:{type:'string'},prompt:{type:'string'},'max-steps':{type:'string'}}});
 if(v['no-auth']&&v['key-env']!==undefined)throw new Error('Use --no-auth or --key-env, not both');
 const home=skyforgeHome(),override={baseURL:v['base-url'],model:v['llm-model'],keyEnv:v['no-auth']?'':v['key-env']};
 if(command==='sessions')return listSessions(home);
 if(command==='config'){
  const config=Object.values(override).some(x=>x!==undefined)?await saveConfig(home,override):await readConfig(home);
  const {apiKey,...effective}=resolveConfig(config);
  return {home,...effective,credentialConfigured:Boolean(apiKey),credentialSource:effective.keyEnv?'environment':'none'};
 }
 if((!stdin.isTTY||!stdout.isTTY)&&v.prompt===undefined)throw new Error('Interactive mode requires a terminal; use --prompt for a one-shot turn (approval requests are denied without a terminal).');
 const {apiKey,baseURL,model,keyEnv}=resolveConfig(await readConfig(home),process.env,override);
 if(!baseURL||!model)throw new Error('Configure SkyForge first: skyforge config --base-url <provider API base URL> --llm-model <model ID>');
 if(keyEnv&&!apiKey)throw new Error('LLM credential is not set: '+keyEnv+'. Set this environment variable, or use --no-auth for a local no-auth server.');
 const provider=new ChatCompletionProvider({baseURL,model,apiKey});
 const maxSteps=v['max-steps']===undefined?12:Number(v['max-steps']);
 if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>50)throw new Error('max-steps must be 1–50');
 const session=await openSession(home,{id:v.session,identity:{endpoint:provider.endpoint,model:provider.model}});
 const signalController=new AbortController();
 const interrupt=()=>signalController.abort(new Error('Interrupted. Session checkpoint preserved; never blindly repeat a paid task.'));
 const rl=stdin.isTTY&&stdout.isTTY?createInterface({input:stdin,output:stdout}):null;
 process.once('SIGINT',interrupt);rl?.on('SIGINT',interrupt);
 const approval=async({reason,toolName,exec})=>{
  if(!rl)return 'denied-no-interactive-terminal';
  const text=terminalText(reason);
  stdout.write('\n[审批] '+toolName+'\n'+text+'\n工具结果可能发送给当前 LLM，并保存于本机会话。\n');
  const answer=await rl.question('仅授权本次操作？输入 yes 确认，其他输入拒绝：',{signal:exec?.signal});
  return answer.trim()==='yes'?'allowed-once':'denied';
 };
 try{
  const tools=createSkyForgeTools({requestApproval:approval});
  const agent=new SkyForgeAgent({provider,tools,session,maxSteps,secrets:[apiKey,process.env.ARK_API_KEY],onToolEvent:({phase,name,content})=>{if(phase==='start')stderr.write('[tool] '+terminalText(name)+'\n');else if(content&&['skyforge_generate','skyforge_download','skyforge_task_status','skyforge_wait'].includes(name)){let result;try{result=JSON.parse(content);}catch{}if(result?.id)stderr.write('[task] '+terminalText(result.id)+(result.status?' '+terminalText(result.status):'')+(result.path?' '+terminalText(result.path):'')+'\n');}}});
  stderr.write('SkyForge · '+terminalText(model)+'\nSession: '+session.id+'\n会话保存在本机；消息、工具参数和结果会发送给已配置的 LLM。\n');
  const turn=async(prompt)=>{const result=await agent.runTurn(prompt,{signal:signalController.signal});stdout.write('\nSkyForge: '+terminalText(result.text)+'\n');};
  if(v.prompt!==undefined){await turn(v.prompt);return;}
  stdout.write('输入 /exit 结束（使用 skyforge agent --session '+session.id+' 恢复）。\n');
  while(!signalController.signal.aborted){
   const input=await rl.question('\n你 > ',{signal:signalController.signal});
   if(['/exit','/quit'].includes(input.trim()))break;
   if(input.trim())await turn(input);
  }
 }finally{rl?.close();process.removeListener('SIGINT',interrupt);await session.close();}
}
