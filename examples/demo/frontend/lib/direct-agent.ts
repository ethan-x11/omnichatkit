import analytics from "@/generated/analytics.json";
import components from "@/generated/catalog.json";
import dashboard from "@/generated/dashboard.json";
import {InferenceError,chat,explain,type ChatMessage,type Piece,type Provider} from "./inference";
import {gallery,intent,isTitle,simulate,type Message,type Turn} from "./simulation";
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

/** Streams one message and returns whether it held an answer. Pass collect to keep the answer out of the chat. */
async function* speak(pieces:AsyncIterable<Piece>,collect?:(text:string)=>void):AsyncGenerator<Frame,boolean>{
  const messageId=crypto.randomUUID();
  const write=(delta:string):Frame=>({type:"TEXT_MESSAGE_CONTENT",messageId,delta});
  let started=false,thinking=false,answered=false;
  for await(const {type,text} of pieces){
    const thought=type==="thought";
    answered||=!thought;
    if(!thought)collect?.(text);
    // The chat folds text between these tags into a Thought.
    const delta=(thought===thinking?"":thought?"<think>":"</think>")+(thought||!collect?text:"");
    thinking=thought;
    if(!delta)continue;
    if(!started)yield {type:"TEXT_MESSAGE_START",messageId,role:"assistant"};
    started=true;
    yield write(delta);
  }
  if(thinking)yield write("</think>");
  if(started)yield {type:"TEXT_MESSAGE_END",messageId};
  return answered;
}

type Run={provider:Provider;thinking?:boolean;signal:AbortSignal};
async function* build(kind:string,prompt:string,{provider,...options}:Run):AsyncGenerator<Frame>{
  const until=Date.now()+patience;
  const surfaceId="ui-"+crypto.randomUUID();
  const template:Frame[]=kind==="dashboard"?dashboard:kind==="form"?templateFor("advanced-form-validator"):closest(prompt);
  let system=instructions(kind,template),frames:Frame[]|null=null;
  for(let attempt=0;attempt<2&&!frames;attempt++){
    let reply="";
    yield* speak(chat(provider,[{role:"system",content:system},{role:"user",content:prompt}],{...options,limit:Math.max(1,until-Date.now())}),text=>{reply+=text});
    frames=readSurface(reply,surfaceId);
    system+=" The previous response failed validation. Simplify and match the example exactly.";
  }
  yield* say(frames?"Generated interface":"Template fallback · The model returned invalid UI.");
  for(const value of frames??readSurface(JSON.stringify(template),surfaceId)??[])yield {type:"CUSTOM",name:"a2ui",value};
}

async function* answer(messages:Message[],{provider,...options}:Run):AsyncGenerator<Frame>{
  const history=messages.slice(-24).flatMap(({role,content}):ChatMessage[]=>(role==="user"||role==="assistant")&&content?[{role,content}]:[]);
  if(!(yield* speak(chat(provider,[{role:"system",content:persona},...history],{...options,limit:patience}))))throw new InferenceError("empty");
}

async function* run({messages,runId,threadId,forwardedProps}:Turn,provider:Provider,signal:AbortSignal):AsyncGenerator<Frame>{
  const options={provider,signal,thinking:forwardedProps?.thinking};
  yield {type:"RUN_STARTED",runId,threadId};
  try{
    const {kind}=intent(messages),last=messages.at(-1)?.content??"";
    // The request brings its own instructions, and a title needs no thinking.
    if(isTitle({threadId}))yield* speak(chat(provider,[{role:"user",content:last}],{...options,thinking:false,limit:60000}));
    else if(kind==="chat")yield* answer(messages,options);
    else yield* build(kind,last,options);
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
  // Scripted thoughts would pass for the model's own here, so leave them out.
  if(input.envelope||!isTitle(input)&&["result","example","booking","weather"].includes(intent(input.messages).kind))return simulate(JSON.stringify({...input,forwardedProps:{}}),signal);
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
