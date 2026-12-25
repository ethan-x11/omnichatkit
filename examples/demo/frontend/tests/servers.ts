import {spawn,type ChildProcess} from "node:child_process";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";

const stopped=(child:ChildProcess)=>()=>{if(child.exitCode===null)child.kill()};

// Own the process directly. A Windows command shell can orphan the server.
function launch(file:string,args:string[],{cwd,env,ready}:{cwd?:string;env:Record<string,string>;ready:string}){
  const child=spawn(file,args,{cwd,env:{...process.env,...env},stdio:["ignore","pipe","pipe"],windowsHide:true});
  const stop=stopped(child);
  let log="";
  return new Promise<()=>void>((resolve,reject)=>{
    const fail=(why:string)=>{clearTimeout(deadline);stop();reject(Error(why+"\n"+log.slice(-2000)))};
    const deadline=setTimeout(()=>fail("Startup timed out"),30000);
    const listen=(data:Buffer)=>{
      log+=data;
      if(log.includes(ready)){clearTimeout(deadline);resolve(stop)}
    };
    child.stdout.on("data",listen);child.stderr.on("data",listen);
    child.once("error",error=>fail(error.message));
    child.once("exit",code=>fail("Exited with "+code));
  });
}

export const startSite=(port:number,env:Record<string,string>)=>launch(process.execPath,
  ["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{env:{NEXT_TELEMETRY_DISABLED:"1",...env},ready:"Ready in"});

export const startBackend=(python:string,port:number,env:Record<string,string>)=>launch(python,
  ["-m","uvicorn","app.main:app","--host","127.0.0.1","--port",String(port)],{cwd:"../backend",env,ready:"Uvicorn running"});

export async function freePort(){
  const server=createServer();
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const {port}=server.address() as AddressInfo;
  await new Promise(resolve=>server.close(resolve));
  return port;
}

/** Answers like Open-Meteo, so the weather agent works without the internet. */
export async function fakeWeather(){
  const server=createServer((request,response)=>{
    const {pathname,searchParams}=new URL(request.url!,"http://localhost");
    response.setHeader("Content-Type","application/json");
    response.end(JSON.stringify(pathname==="/search"?{results:[{name:searchParams.get("name"),country:"Testland",latitude:1,longitude:2}]}:{
      current:{temperature_2m:21.5,relative_humidity_2m:44,wind_speed_10m:7,weather_code:2},
      daily:{time:["2026-01-01"],temperature_2m_max:[24],temperature_2m_min:[15],weather_code:[0]},
    }));
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const origin="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  return {env:{GEOCODING_URL:origin+"/search",WEATHER_URL:origin+"/forecast"},close:()=>{server.closeAllConnections();server.close()}};
}

const card=(surfaceId:string)=>[{version:"1.0",createSurface:{surfaceId,components:[{id:"root",component:"Text",text:"Card from the test model"}]}}];
const title={id:"title",component:"Text",text:"Card from the test model"};
const form=[{version:"1.0",createSurface:{surfaceId:"mine",dataModel:{who:""},components:[
  {id:"root",component:"Column",children:["title","who","send"]},title,
  {id:"who",component:"TextField",label:"Your name",value:{"@path":"/who"}},
  {id:"send",component:"Button",child:"send_label",action:{event:{name:"greet",context:{who:{"@path":"/who"}}}}},
  {id:"send_label",component:"Text",text:"Greet"},
]}}];
const greeting=(surfaceId:string,who:string)=>[{version:"1.0",updateComponents:{surfaceId,components:[
  {id:"root",component:"Column",children:["title","who","send","note"]},{id:"note",component:"Text",text:"Hello "+who},
]}}];
type Turn={role:string;content:string|null};
/** The next step of a Python agent. Each one says who it is in its system turn. */
function agent(system:string,messages:Turn[]){
  const last=messages.at(-1)!,prompt=messages.findLast(turn=>turn.role==="user")?.content??"";
  const toolCall=(name:string,args:object)=>({tool_calls:[{index:0,id:"call_1",type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  if(last.role==="tool"){
    if(system.includes("Weather Analyst"))return {content:"Weather report"};
    if(system.includes("UI generator"))return {content:"Drew a card"};
    return {content:last.content?.includes("reserved")?"Two seats are reserved in this simulation.":"The agents are done."};
  }
  if(system.includes("Weather Analyst"))return toolCall("get_weather_data",{loc:"Austin"});
  const [,used,who]=/The user used the interface `(\w+)`[^]*"who": "(\w+)"/.exec(prompt)??[];
  if(system.includes("UI generator"))return toolCall("render_dynamic_ui",{payload:used?greeting(used,who):form});
  if(prompt.includes("weather"))return toolCall("agent_router",{route:["weather-agent"],instructions:"Look up Austin"});
  if(prompt.includes("dashboard"))return toolCall("agent_router",{route:["genui-agent"],instructions:"Draw a dashboard"});
  if(prompt.includes("Reserve"))return toolCall("reserveSeats",{seats:2});
}

type Seen={method:string;path:string;key:string;body:{model?:string;stream?:boolean;messages?:Turn[];tools?:unknown[];max_tokens?:number;reasoning_effort?:string}|null};
/** OmniChatKit asks for the title of a new chat in a request of its own. */
export const forTitle=({body}:Seen)=>!!body?.messages?.[0].content?.startsWith("Write a title");
/** A small OpenAI-compatible server. The last message decides how it behaves. */
export async function fakeModel({key="",models=["test-model","text-embedding-test"]}:{key?:string;models?:string[]}={}){
  const seen:Seen[]=[];
  const server=createServer(async(request,response)=>{
    const chunks:Buffer[]=[];
    for await(const chunk of request)chunks.push(chunk);
    const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,content-type","Access-Control-Allow-Private-Network":"true"};
    const json=(status:number,value:unknown)=>{
      response.writeHead(status,{"Content-Type":"application/json",...cors});
      response.end(JSON.stringify(value));
    };
    if(request.method==="OPTIONS"){response.writeHead(204,cors);response.end();return}
    const given=(request.headers.authorization??"").replace("Bearer ","");
    const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):null;
    const asked:Seen={method:request.method!,path:request.url!,key:given,body};
    seen.push(asked);
    // LM Studio repeats a malformed token in its reply, so this does too.
    if(key&&given!==key)return json(401,{error:{message:"Malformed API token provided: "+given,code:"invalid_api_key"}});
    if(request.url==="/v1/models")return json(200,{object:"list",data:models.map(id=>({id,object:"model"}))});
    if(request.url!=="/v1/chat/completions")return json(200,{error:"Unexpected endpoint or method."});
    if(body.model==="new-style"&&body.max_tokens)return json(400,{error:{message:"Use max_completion_tokens instead."}});
    if(!models.includes(body.model)&&body.model!=="new-style")return json(404,{error:{message:`model "${body.model}" not found`}});
    if(body.model==="fixed"&&body.reasoning_effort)return json(400,{error:{message:"Unknown field reasoning_effort."}});
    const wanted=body.messages.at(-1).content,system=body.messages[0].content;
    if(forTitle(asked)&&wanted.includes("nameless"))return json(500,{error:{message:"Out of memory."}});
    // Gemma 4 listens to a marker, and Ollama names the field differently from LM Studio.
    const gemma=body.model.startsWith("gemma"),thinks=gemma?system.startsWith("<|think|>"):body.reasoning_effort==="high";
    const idea=thinks?{[gemma?"reasoning":"reasoning_content"]:"Weighing the options."}:{};
    const content=forTitle(asked)?'Title: "Named by the test model"':!system.includes("Generate a single A2UI")?"Streaming from the test model"
      :wanted.includes("broken")?"Sorry, here is your interface: {"
      :"<think>A card.</think>Sure!\n```json\n"+JSON.stringify(card("mine"))+"\n```";
    if(!body.stream)return json(200,{id:"x",object:"chat.completion",choices:[{index:0,message:{role:"assistant",content,...idea}}]});
    response.writeHead(200,{"Content-Type":"text/event-stream",...cors});
    const write=(delta:unknown)=>response.write("data: "+JSON.stringify({id:"x",object:"chat.completion.chunk",choices:[{index:0,delta}]})+"\n\n");
    const send=(content:string)=>write({content});
    for(const [name,text] of Object.entries(idea))for(const part of text.match(/.{1,9}/g)!)write({[name]:part});
    if(wanted==="stop halfway"){send("Half a rep");setTimeout(()=>response.destroy(),150);return}
    if(wanted==="end early"){send("Half a rep");response.end();return}
    const next=body.tools&&agent(system,body.messages);
    if(next)write(next);
    else for(const part of content.match(/[\s\S]{1,12}/g)!)send(part);
    response.end("data: [DONE]\n\n");
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const origin="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  return {origin,url:origin+"/v1",seen,close:()=>{server.closeAllConnections();server.close()}};
}
