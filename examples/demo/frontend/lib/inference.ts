// Talks to OpenAI-compatible servers straight from the browser. Nothing here passes through this site.
export const servers={
  ollama:{name:"Ollama",url:"http://127.0.0.1:11434/v1"},
  lmstudio:{name:"LM Studio",url:"http://127.0.0.1:1234/v1"},
  custom:{name:"Custom",url:""},
};
export type Server=keyof typeof servers;
export type Provider={server:Server;url:string;key:string;model:string};
export type ChatMessage={role:"system"|"user"|"assistant";content:string};
export type Piece={type:"text"|"thought";text:string};
export type Reason="address"|"empty"|"failed"|"interrupted"|"key"|"limit"|"missing-key"|"model"|"no-list"|"timeout"|"unreachable";

/** Carries only a reason. Provider error text can repeat the key, so it never leaves this file. */
export class InferenceError extends Error{
  constructor(readonly reason:Reason,readonly status=0){super(reason);this.name="InferenceError"}
}

export const isLoopback=(hostname:string)=>["localhost","127.0.0.1","[::1]"].includes(hostname);

/** Returns the cleaned base URL, or an empty string if it is not safe to use. Matches Provider in the Python backend. */
export function baseUrl(value:string){
  const text=value.trim();
  if(text.includes("\\")||!URL.canParse(text))return "";
  const url=new URL(text);
  if(url.username||url.password||url.search||url.hash)return "";
  if(url.protocol!=="https:"&&!(url.protocol==="http:"&&isLoopback(url.hostname)))return "";
  return url.href.replace(/\/+$/,"");
}

export const label=({server,url}:Pick<Provider,"server"|"url">)=>server==="custom"&&URL.canParse(url)?new URL(url).host:servers[server].name;

async function refusal(response:Response,key:string){
  const {status}=response;
  if(status===401||status===403)return new InferenceError(key?"key":"missing-key",status);
  if(status===429)return new InferenceError("limit",status);
  const detail=await response.text().catch(()=>"");
  if(/model/i.test(detail)&&/not.?found|not exist|not.?loaded|no models|unknown model|invalid model/i.test(detail))return new InferenceError("model",status);
  return new InferenceError(status===404||status===405?"address":"failed",status);
}

type Options={body?:Record<string,unknown>;signal?:AbortSignal;limit:number};
async function request({url,key}:Provider,path:string,{body,signal,limit}:Options){
  // Fetch rejects other characters in a header with the same error as an unreachable server.
  if(/[^\x21-\x7e]/.test(key))throw new InferenceError("key");
  const deadline=AbortSignal.timeout(limit);
  let response:Response;
  try{
    response=await fetch(url+path,{
      method:body?"POST":"GET",body:body&&JSON.stringify(body),
      headers:{...(body&&{"Content-Type":"application/json"}),...(key&&{Authorization:"Bearer "+key})},
      signal:signal?AbortSignal.any([signal,deadline]):deadline,
      credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:"no-store",
    });
  }catch(error){
    if(signal?.aborted)throw error;
    throw new InferenceError(deadline.aborted?"timeout":"unreachable");
  }
  if(!response.ok)throw await refusal(response,key);
  return response;
}

/** Lists chat models. The limit leaves time to answer the browser's local network prompt. */
export async function discover(provider:Provider,signal?:AbortSignal){
  let response:Response;
  try{response=await request(provider,"/models",{signal,limit:30000})}
  catch(error){
    if(error instanceof InferenceError&&error.reason==="address")throw new InferenceError("no-list",error.status);
    throw error;
  }
  const models:unknown=(await response.json().catch(()=>null))?.data;
  if(!Array.isArray(models))throw new InferenceError("no-list");
  return models.map(model=>model?.id).filter((id):id is string=>typeof id==="string"&&!/embed/i.test(id)).slice(0,200);
}

/** Asks for a two token reply, which proves the address, key and model together. */
export async function connect(provider:Provider,signal?:AbortSignal){
  const ask=(limit:Record<string,number>)=>request(provider,"/chat/completions",{signal,limit:90000,
    body:{model:provider.model,messages:[{role:"user",content:"Reply with OK."}],...limit}});
  let response:Response;
  try{response=await ask({max_tokens:2})}
  catch(error){
    // Some newer models only accept the second name.
    if(!(error instanceof InferenceError&&error.reason==="failed"&&(error.status===400||error.status===422)))throw error;
    response=await ask({max_completion_tokens:2});
  }
  const reply=await response.json().catch(()=>null);
  // Some servers answer an unknown path with 200 and an error body.
  if(!Array.isArray(reply?.choices))throw new InferenceError("address");
}

/** Yields the data of each server-sent event. Every event these APIs send fits on one line. */
export async function* readEvents(stream:ReadableStream<Uint8Array>){
  const reader=stream.getReader();
  const decoder=new TextDecoder();
  let pending="",open=true;
  try{
    while(open){
      const {done,value}=await reader.read();
      open=!done;
      pending+=done?decoder.decode()+"\n":decoder.decode(value,{stream:true});
      const lines=pending.split(/\r?\n/);
      pending=lines.pop()??"";
      for(const line of lines)if(line.startsWith("data:"))yield line.slice(5).trim();
    }
  }finally{
    // A failed stream rejects cancel with the error that is already on its way out.
    if(open)await reader.cancel().catch(()=>undefined);
    reader.releaseLock();
  }
}

const gemma4=/(?:^|\/)gemma-?4(?:[-.:]|$)/i;
/** Asks for thinking or for none. Leaves the model's own default alone when there is no preference. */
export function withThinking({server,url,model}:Provider,messages:ChatMessage[],thinking?:boolean){
  if(thinking===undefined)return {messages};
  // LM Studio starts Gemma 4's thinking on a marker at the top of the system turn. Ollama and hosted APIs use the setting.
  const marked=gemma4.test(model)&&server!=="ollama"&&url.startsWith("http:");
  if(!thinking||!marked)return {messages,reasoning_effort:thinking?"high":"none"};
  const [first,...rest]=messages,marker="<|think|>\n";
  return {messages:first?.role==="system"?[{...first,content:marker+first.content},...rest]:[{role:"system" as const,content:marker},...messages]};
}

// Connections whose server refused the setting. Their models decide for themselves.
const undecided=new WeakSet<Provider>();
async function ask(provider:Provider,messages:ChatMessage[],{thinking,signal,limit}:ChatOptions){
  const send=(options:Record<string,unknown>)=>request(provider,"/chat/completions",{signal,limit,body:{model:provider.model,stream:true,...options}});
  if(thinking===undefined||undecided.has(provider))return send({messages});
  try{return await send(withThinking(provider,messages,thinking))}
  catch(error){
    if(!(error instanceof InferenceError&&(error.status===400||error.status===422)))throw error;
    const response=await send({messages});
    undecided.add(provider);
    return response;
  }
}

type ChatOptions={thinking?:boolean;signal?:AbortSignal;limit:number};
// LM Studio and Ollama use different names for the same thing.
function* pieces(part?:{content?:unknown;reasoning_content?:unknown;reasoning?:unknown}):Generator<Piece>{
  const thought=part?.reasoning_content||part?.reasoning;
  if(typeof thought==="string"&&thought)yield {type:"thought",text:thought};
  if(typeof part?.content==="string"&&part.content)yield {type:"text",text:part.content};
}

export async function* chat(provider:Provider,messages:ChatMessage[],options:ChatOptions):AsyncGenerator<Piece>{
  const {signal,limit}=options,until=Date.now()+limit;
  const response=await ask(provider,messages,options);
  if(!response.body)throw new InferenceError("failed");
  if(!response.headers.get("content-type")?.includes("event-stream")){
    const message=(await response.json().catch(()=>null))?.choices?.[0]?.message;
    if(typeof message?.content!=="string")throw new InferenceError("failed");
    yield* pieces(message);
    return;
  }
  let finished=false;
  try{
    for await(const data of readEvents(response.body)){
      if(data==="[DONE]")return;
      const chunk=JSON.parse(data);
      if(chunk.error)throw new InferenceError("failed");
      const choice=chunk.choices?.[0];
      yield* pieces(choice?.delta);
      finished||=Boolean(choice?.finish_reason);
    }
  }catch(error){
    if(signal?.aborted||error instanceof InferenceError)throw error;
    throw new InferenceError(Date.now()>=until?"timeout":error instanceof SyntaxError?"failed":"interrupted");
  }
  // Never pass off half a reply as a whole one.
  if(!finished)throw new InferenceError("interrupted");
}

/** Says what went wrong and what to do about it, without repeating anything the server said. */
export function explain({reason}:InferenceError,provider:Provider,page:{hostname:string;origin:string}=location){
  const name=label(provider),{server,model}=provider;
  const {host,hostname}=new URL(provider.url);
  const hosted=!isLoopback(page.hostname);
  const permission=hosted&&isLoopback(hostname)?" Allow local network access if the browser asks.":"";
  switch(reason){
    case "missing-key":return server==="lmstudio"
      ?"LM Studio needs an API token. Create one in its Developer page under Server Settings, then paste it here."
      :server==="ollama"?"This Ollama server needs an API key. Choose Custom to enter one."
      :name+" needs an API key.";
    case "key":
      if(server==="lmstudio"&&!provider.key.startsWith("sk-lm-"))return "This key isn’t from LM Studio, whose tokens start with sk-lm-. Create one in its Developer page under Server Settings. To use another service’s key, choose Custom.";
      return name+" rejected the API key. Check that you copied all of it and nothing else.";
    case "model":return `${name} can’t find “${model}”. Check the name, and that the model is downloaded.`;
    case "address":return "There is no chat API at this address. "+(servers[server].url?`${name} normally uses ${servers[server].url}.`:"Base URLs usually end in /v1.");
    case "no-list":return name+" didn’t list its models. Type a model name.";
    case "limit":return name+" says its rate limit or quota is used up. Try again later.";
    case "timeout":return name+" took too long. The model may still be loading, so try again.";
    case "interrupted":return name+" stopped before the reply was finished. Try again.";
    case "empty":return name+" sent an empty reply. Try again or choose another model.";
    case "failed":return name+" couldn’t complete the request. Check its log.";
    case "unreachable":
      if(server==="ollama")return `Can’t reach Ollama at ${host}. Check that it is running.${permission}`+(hosted?` Then add ${page.origin} to OLLAMA_ORIGINS and restart it.`:"");
      if(server==="lmstudio")return `Can’t reach LM Studio at ${host}. Start its server and turn on CORS in Server Settings.${permission}`;
      return `Can’t reach ${name}. Check the address.${permission} Some APIs refuse calls from web pages, and those need the Python backend.`;
  }
}
