import analytics from "@/generated/analytics.json";
import components from "@/generated/catalog.json";
import dashboard from "@/generated/dashboard.json";
import {InferenceError,chat,explain,type ChatMessage,type Provider} from "./inference";
import {gallery,intent,simulate,type Message,type Turn} from "./simulation";
import {readSurface,type Frame} from "./surface-check";

/** Slow computers need minutes to write a whole interface. */
export const patience=300000;
const persona=`You are the OmniChatKit demo assistant. OmniChatKit is an open source React toolkit for AI chat: \
streaming messages, tool calls with approval, sessions, and interactive A2UI interfaces, with adapters for AG-UI, A2A, MCP and Classic. \
Answer directly, using Markdown. Say so if you are not sure about a detail. Never claim to have made a real reservation or purchase. \
Do not ask for credentials.`;

const templateFor=(slug:string)=>gallery.find(example=>example.slug===slug)!.messages;
const words=(text:string)=>new Set(text.toLowerCase().match(/[a-z]{3,}/g));

function closest(prompt:string){
  const wanted=words(prompt);
  const score=({name,description}:typeof gallery[number])=>[...words(name+" "+description)].filter(word=>wanted.has(word)).length;
  return gallery.reduce((best,example)=>score(example)>score(best)?example:best).messages;
}

function instructions(kind:string,template:Frame[]){
  return "Generate a single A2UI 1.0 interface using fictional data. Return ONLY a JSON array of messages. "
    +"Use one createSurface with an inline components array and dataModel. Use id root. "
    +"Use @path for values. Buttons use action.event with a name and context. Never ask for secrets. "
    +`Basic component names: ${components.join(", ")}. `
    // Leave the charts out of other requests. Small models have little room to spare.
    +(kind==="dashboard"?`Use @catalogId ${analytics.catalogId} on custom components only: ${JSON.stringify(analytics.components)}. `:"")
    +`Example format: ${JSON.stringify(template)}`;
}

function* say(text:string):Generator<Frame>{
  const messageId=crypto.randomUUID();
  yield {type:"TEXT_MESSAGE_START",messageId,role:"assistant"};
  yield {type:"TEXT_MESSAGE_CONTENT",messageId,delta:text};
  yield {type:"TEXT_MESSAGE_END",messageId};
}

async function* build(kind:string,prompt:string,provider:Provider,signal:AbortSignal):AsyncGenerator<Frame>{
  const until=Date.now()+patience;
  const surfaceId="ui-"+crypto.randomUUID();
  const template:Frame[]=kind==="dashboard"?dashboard:kind==="form"?templateFor("advanced-form-validator"):closest(prompt);
  let system=instructions(kind,template),frames:Frame[]|null=null;
  for(let attempt=0;attempt<2&&!frames;attempt++){
    let reply="";
    for await(const delta of chat(provider,[{role:"system",content:system},{role:"user",content:prompt}],signal,Math.max(1,until-Date.now())))reply+=delta;
    frames=readSurface(reply,surfaceId);
    system+=" The previous response failed validation. Simplify and match the example exactly.";
  }
  yield* say(frames?"Generated interface":"Template fallback · The model returned invalid UI.");
  for(const value of frames??readSurface(JSON.stringify(template),surfaceId)??[])yield {type:"CUSTOM",name:"a2ui",value};
}

async function* answer(messages:Message[],provider:Provider,signal:AbortSignal):AsyncGenerator<Frame>{
  const history=messages.slice(-24).flatMap(({role,content}):ChatMessage[]=>(role==="user"||role==="assistant")&&content?[{role,content}]:[]);
  const messageId=crypto.randomUUID();
  let started=false;
  for await(const delta of chat(provider,[{role:"system",content:persona},...history],signal,patience)){
    if(!started)yield {type:"TEXT_MESSAGE_START",messageId,role:"assistant"};
    started=true;
    yield {type:"TEXT_MESSAGE_CONTENT",messageId,delta};
  }
  if(!started)throw new InferenceError("empty");
  yield {type:"TEXT_MESSAGE_END",messageId};
}

async function* run({messages,runId,threadId}:Turn,provider:Provider,signal:AbortSignal):AsyncGenerator<Frame>{
  yield {type:"RUN_STARTED",runId,threadId};
  try{
    const {kind}=intent(messages);
    if(kind==="chat")yield* answer(messages,provider,signal);
    else yield* build(kind,messages.at(-1)?.content??"",provider,signal);
  }catch(error){
    if(signal.aborted)return;
    if(!(error instanceof InferenceError))throw error;
    yield {type:"RUN_ERROR",code:"INFERENCE_FAILED",message:explain(error,provider)};
    return;
  }
  yield {type:"RUN_FINISHED",runId,threadId};
}

/** Answers like the Python agent does, as the same AG-UI stream. Guided examples, weather, bookings and actions stay simulated. */
export function respond(body:string,provider:Provider,signal:AbortSignal){
  const input=JSON.parse(body);
  if(input.envelope||["result","example","booking","weather"].includes(intent(input.messages).kind))return simulate(body,signal);
  const frames=run(input,provider,signal);
  const encoder=new TextEncoder();
  return new Response(new ReadableStream<Uint8Array>({
    async pull(controller){
      const {done,value}=await frames.next();
      if(done)controller.close();
      else controller.enqueue(encoder.encode("data: "+JSON.stringify(value)+"\n\n"));
    },
    async cancel(){await frames.return(undefined)},
  }),{headers:{"content-type":"text/event-stream"}});
}
