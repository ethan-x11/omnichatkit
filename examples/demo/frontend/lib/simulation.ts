import examples from "@/generated/examples.json";
import dashboard from "@/generated/dashboard.json";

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

type Message={role:string;content?:string};
type Turn={messages:Message[];runId:string;threadId:string};
type Frame=Record<string,unknown>;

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

function frames({messages,runId,threadId}:Turn){
  const last=messages.at(-1);
  const input=last?.content?.toLowerCase().trim()??"";
  const messageId=crypto.randomUUID(),toolCallId=crypto.randomUUID();
  const out:Frame[]=[{type:"RUN_STARTED",runId,threadId}];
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
  const match=gallery.find(e=>input===promptFor(e.slug).toLowerCase() || input===e.name.toLowerCase());
  if(last?.role==="tool"){
    text(JSON.parse(input).status==="reserved"?"Simulated reservation confirmed.":"Reservation cancelled.");
  }else if(match){
    text("**"+match.name+"** · Sample data");
    render(match.messages);
  }else if(/reserv|book seats/.test(input)){
    text("Review this simulated booking before continuing.");
    tool("reserveSeats",{seats:2});
  }else if(/dashboard|chart|table|gauge/.test(input)){
    text("**Support overview** · Sample data from 9,920 conversations.");
    render(dashboard);
  }else if(/form|register|weather|forecast/.test(input)){
    const weather=/weather|forecast/.test(input);
    if(weather){
      tool("get_weather",{city:"Austin"});
      out.push({type:"TOOL_CALL_RESULT",toolCallId,content:"Austin · Sample forecast"});
    }
    text(weather?"Here’s a **sample forecast** for Austin.":"Try the validation rules with fictional contact details.");
    render(gallery.find(e=>e.slug===(weather?"weather-current":"advanced-form-validator"))!.messages);
  }else if(/omnichat|hello|^hi\b|stream|markdown/.test(input)){
    text("**OmniChatKit** is a React toolkit for AI chat. This response is streaming through its AG-UI adapter.\n\n- Render interactive forms with **A2UI 1.0**\n- Inspect tool calls as they run\n- Try **Reserve two seats** to approve or reject an action");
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
