// OpenAI-compatible Chat Completions protocol, independent of model vendor.
export function completionEndpoint(baseURL){
 let u;try{u=new URL(baseURL);}catch{throw new Error('Invalid LLM base URL');}
 const loopback=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
 if(u.username||u.password||u.search||u.hash||!(u.protocol==='https:'||(u.protocol==='http:'&&loopback)))throw new Error('LLM URL must be HTTPS (HTTP is allowed for localhost), without credentials, query or fragment');
 u.pathname=u.pathname.replace(/\/+$/,'');
 if(!u.pathname.endsWith('/chat/completions'))u.pathname+='/chat/completions';
 return u.toString();
}
export class ChatCompletionProvider {
 constructor({baseURL,model,apiKey,fetchImpl=globalThis.fetch,timeoutMs=180000}={}){
  if(typeof model!=='string'||!model.trim())throw new Error('Set an LLM model ID (not a 3D generation model ID)');
  this.endpoint=completionEndpoint(baseURL);this.model=model;this.key=apiKey;this.fetch=fetchImpl;this.timeoutMs=timeoutMs;
 }
 async complete({messages,tools,signal}){
  const timeout=AbortSignal.timeout(this.timeoutMs);
  const response=await this.fetch(this.endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(this.key?{Authorization:'Bearer '+this.key}:{})},body:JSON.stringify({model:this.model,messages,tools,tool_choice:'auto',stream:false}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(!response.ok)throw new Error('LLM HTTP '+response.status+'; verify base URL, LLM model ID, credentials and tool-calling support.');
  const result=await response.json();
  const choice=result?.choices?.[0],message=choice?.message;
  if(!message||message.role!=='assistant')throw new Error('LLM did not return an assistant message');
  if(![undefined,null,'stop','tool_calls','length','content_filter'].includes(choice.finish_reason))throw new Error('LLM completion ended with a provider-specific error status');
  // DeepSeek and other reasoning providers may require this exact field in later tool turns.
  const assistant={role:'assistant',content:typeof message.content==='string'?message.content:null};
  if(typeof message.reasoning_content==='string')assistant.reasoning_content=message.reasoning_content;
  if(Array.isArray(message.tool_calls)&&message.tool_calls.length){
   if(choice.finish_reason==='length')throw new Error('LLM tool arguments were truncated; no tools executed');
   assistant.tool_calls=message.tool_calls.map(c=>{
    if(c?.type!=='function'||typeof c.id!=='string'||!c.id||typeof c.function?.name!=='string'||typeof c.function?.arguments!=='string')throw new Error('Invalid LLM tool call');
    return {id:c.id,type:'function',function:{name:c.function.name,arguments:c.function.arguments}};
   });
  }
  return assistant;
 }
}
