import examples from "@/generated/examples.json";
import dashboard from "@/generated/dashboard.json";
import {protocols} from "./protocols";

export type Example={name:string;description:string;slug:string;messages:Record<string,unknown>[]};
export const gallery: Example[]=examples;
export const promptFor=(slug:string)=>"Example: "+slug;
export const prompts=[
  ["Streaming","What is OmniChatKit?"],
  ["Weather","What's the weather in Austin?"],
  ["Form","Create a registration form"],
  ["Dashboard","Build a support dashboard"],
  ["Approval","Reserve two seats"],
];
/** Starters for an empty chat. They read like real requests, because a connected model answers them itself. */
export const starters:{label:string;prompt:string;slug?:string}[]=[
  {label:"What can you do?",prompt:"What can you do?"},
  {label:"Track a flight",prompt:"Show a flight status card",slug:"flight-status"},
  {label:"Find a recipe",prompt:"Show a recipe card for dinner",slug:"recipe-card"},
  {label:"Plan my day",prompt:"Make a schedule card for a busy workday",slug:"calendar-day"},
];

export type Message={role:string;content?:string};
export type Turn={messages:Message[];runId:string;threadId:string;forwardedProps?:{thinking?:boolean}};
type Frame=Record<string,unknown>;
// OmniChatKit asks for the title of a new chat on a thread of its own. Nobody sees that request.
export const isTitle=({threadId}:Pick<Turn,"threadId">)=>threadId.startsWith("title_");

// Whole words only. These also decide which messages reach a connected model, so "information" must not ask for a form.
const topics=[
  ["booking",/\b(reserve|reservations?|book seats)\b/],
  ["weather",/\b(weather|forecast)\b/],
  ["dashboard",/\b(dashboard|chart|table|gauge)s?\b/],
  ["form",/\b(forms?|registration)\b/],
  ["interface",/\b(ui|a2ui|interface|widget|card|grid|graph|visualize)s?\b/],
] as const;
export function intent(messages:Message[]){
  const last=messages.at(-1);
  const input=last?.content?.toLowerCase().trim()??"";
  const example=gallery.find(e=>input===promptFor(e.slug).toLowerCase() || input===e.name.toLowerCase());
  const kind=last?.role==="tool"?"result":example?"example":topics.find(([,pattern])=>pattern.test(input))?.[0]??"chat";
  return {kind,input,example};
}
/** Scripted replies draw the catalog example that fits a starter. */
function scripted(messages:Message[]){
  const asked=intent(messages),starter=starters.find(({prompt})=>prompt.toLowerCase()===asked.input);
  const example=gallery.find(({slug})=>slug===starter?.slug);
  return example?{...asked,kind:"example" as const,example}:asked;
}

export function confirmation(action?:{name:string;surfaceId:string;sourceComponentId?:string}){
  if(!action)return [];
  if(action.sourceComponentId==="add_btn"||action.sourceComponentId==="purchase_btn"){
    const added=action.name==="add_to_cart";
    const components=added?[
      {id:"add_btn",component:"Text",text:"✓ In cart"},
      {id:"purchase_btn_text",component:"Text",text:"Checkout"},
    ]:[{id:"actions",component:"Text",text:"**✓ Order confirmed** · Demo only. No charge."}];
    return [{version:"1.0",updateComponents:{surfaceId:action.surfaceId,components}}];
  }
  return [{version:"1.0",updateComponents:{surfaceId:action.surfaceId,components:[
    {id:"root",component:"Text",text:"**"+action.name.replaceAll("_"," ")+"** · Demo action completed."}
  ]}}];
}
export const mediaPolicy=(url:string)=>url.startsWith("https://images.unsplash.com/");

const thoughts:Record<string,string>={
  weather:"They want a forecast. I need the weather tool first, then a card that is easy to scan.",
  form:"A form needs clear labels and checks that explain themselves. I will use fictional contact details.",
  dashboard:"The numbers matter most here. A few small charts will say more than a long paragraph.",
  booking:"Booking changes something, so I should ask for approval before I use the tool.",
  example:"This one is in the catalog already. I only need to load it and fill in the sample data.",
  chat:"Let me work out what they need. A short answer with something to try next will help most.",
};

const aboutKit=/omnichat|hello|^hi\b|stream|markdown/;
const titles:Record<string,string>={weather:"Sample weather forecast",form:"Sample registration form",dashboard:"Support dashboard",booking:"Two-seat reservation"};
/** Scripted chats know their topic. The others keep their first message as the title. */
function titleFor(messages:Message[]){
  // Up to the last closing tag, because people can type that tag too.
  const asked=/<conversation>\nUser: ([^]*)\n<\/conversation>/.exec(messages.at(-1)?.content??"")?.[1]??"";
  const {kind,input,example}=scripted([{role:"user",content:asked}]);
  return example?.name??titles[kind]??(kind==="chat"&&aboutKit.test(input)?"About OmniChatKit":"");
}

function frames({messages,runId,threadId,forwardedProps}:Turn){
  const {kind,input,example}=scripted(messages);
  const messageId=crypto.randomUUID(),toolCallId=crypto.randomUUID();
  const out:Frame[]=[{type:"RUN_STARTED",runId,threadId}];
  function think(body:string){
    const messageId=crypto.randomUUID();
    out.push({type:"TEXT_MESSAGE_START",messageId,role:"assistant"});
    for(const delta of ("<think>"+body+"</think>").match(/\S+\s*/g)??[])out.push({type:"TEXT_MESSAGE_CONTENT",messageId,delta});
    out.push({type:"TEXT_MESSAGE_END",messageId});
  }
  function text(body:string){
    out.push({type:"TEXT_MESSAGE_START",messageId,role:"assistant"});
    for(const delta of body.match(/\S+\s*/g)??[])out.push({type:"TEXT_MESSAGE_CONTENT",messageId,delta});
    out.push({type:"TEXT_MESSAGE_END",messageId});
  }
  function tool(toolCallName:string,args:Frame){
    out.push({type:"TOOL_CALL_START",toolCallId,toolCallName},
      {type:"TOOL_CALL_ARGS",toolCallId,delta:JSON.stringify(args)},{type:"TOOL_CALL_END",toolCallId});
  }
  function render(data:Frame[]){
    const surfaceId="ui-"+crypto.randomUUID();
    // Bind the initial model before any formatDate calls can read it.
    const ordered=data.slice();
    const initial=ordered.findIndex(frame=>frame.updateDataModel && !(frame.updateDataModel as {path?:string}).path);
    if(initial>1)ordered.splice(1,0,...ordered.splice(initial,1));
    for(const frame of ordered){
      const value=structuredClone(frame);
      for(const op of ["createSurface","updateComponents","updateDataModel"]){
        if(value[op])Object.assign(value[op],{surfaceId});
      }
      out.push({type:"CUSTOM",name:"a2ui",value});
    }
  }
  if(isTitle({threadId})){
    const title=titleFor(messages);
    if(title)text(title);
    out.push({type:"RUN_FINISHED",threadId,runId});
    return out;
  }
  if(forwardedProps?.thinking&&kind!=="result")think(thoughts[kind]??thoughts.chat);
  if(kind==="result"){
    text(JSON.parse(input).status==="reserved"?"Simulated reservation confirmed.":"Reservation cancelled.");
  }else if(kind==="example"&&example){
    text("**"+example.name+"** · Sample data");
    render(example.messages);
  }else if(kind==="booking"){
    text("Review this simulated booking before continuing.");
    tool("reserveSeats",{seats:2});
  }else if(kind==="dashboard"){
    text("**Support overview** · Sample data from 9,920 conversations.");
    render(dashboard);
  }else if(kind==="form"||kind==="weather"){
    const weather=kind==="weather";
    if(weather){
      tool("get_weather",{city:"Austin"});
      out.push({type:"TOOL_CALL_RESULT",toolCallId,content:"Austin · Sample forecast"});
    }
    text(weather?"Here’s a **sample forecast** for Austin.":"Try the validation rules with fictional contact details.");
    render(gallery.find(e=>e.slug===(weather?"weather-current":"advanced-form-validator"))!.messages);
  }else if(aboutKit.test(input)){
    text(`**OmniChatKit** is a React toolkit for AI chat. This response is streaming through its [AG-UI](${protocols["AG-UI"]}) adapter.\n\n- Render interactive forms with [A2UI 1.0](${protocols["A2UI"]})\n- Inspect tool calls as they run\n- Try **Reserve two seats** to approve or reject an action`);
  }else{
    text("This is a scripted demo. Try **weather in Austin**, **create a registration form**, **build a dashboard**, or choose a Basic Catalog example.");
  }
  out.push({type:"RUN_FINISHED",threadId,runId});
  return out;
}

export function simulate(body:string,signal:AbortSignal){
  const input=JSON.parse(body);
  if(input.envelope)return Response.json(confirmation(input.envelope.action));
  const queue=frames(input);
  const encoder=new TextEncoder();
  return new Response(new ReadableStream({
    async pull(controller){
      const next=queue.shift();
      if(!next || signal.aborted){controller.close();return}
      await new Promise(resolve=>setTimeout(resolve,next.type==="CUSTOM"?135:36));
      controller.enqueue(encoder.encode("data: "+JSON.stringify(next)+"\n\n"));
    }
  }),{headers:{"content-type":"text/event-stream"}});
}
