"use client";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {useState, useContext, useMemo, useEffect, useRef, useCallback,createContext,type ComponentProps} from "react";
import {OmniChat,useToolAction,useOmniChat,useChatStore} from "omnichatkit";
import {createAGUIAdapter} from "omnichatkit/adapters/ag-ui";
import {ArrowUpRight,SlidersHorizontal,RefreshCw,Trash2} from "lucide-react";
import {gallery,mediaPolicy,promptFor,prompts,simulate} from "@/lib/simulation";
import {signal} from "@/lib/companion";
import {analytics} from "./analytics";
import {BrandMark,repo,useAccent,useTheme} from "./shell";
import {accentSeed} from "@/lib/palette";
import {Connect,type Connection} from "./connect";
import {Button} from "./ui/button";

const delivered = new WeakSet<{text:string}>();
const Prompt=createContext<{text:string}|null>(null);
const empty={token:"",model:""};
function PromptInput(props:ComponentProps<"textarea">){
  const input=useRef<HTMLTextAreaElement>(null);
  const prompt=useContext(Prompt);
  useEffect(()=>{
    const field=input.current;
    if(!field||!prompt||delivered.has(prompt))return;
    // Use the composer's own input and submit handlers so sessions and branches stay intact.
    const timer=setTimeout(()=>{
      delivered.add(prompt);
      const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")?.set;
      set?.call(field,prompt.text);
      field.dispatchEvent(new Event("input",{bubbles:true}));
      requestAnimationFrame(()=>field.form?.requestSubmit());
    },60);
    return ()=>clearTimeout(timer);
  },[prompt]);
  return <textarea {...props} ref={input}/>;
}
const Inspect=createContext<(value:string)=>void>(()=>undefined);
function Booking(){
  const inspect=useContext(Inspect);
  const {processor}=useOmniChat();
  const surfaceId=useChatStore(state=>{
    const ids=state.threadIndex[state.activeSessionId??""]??[];
    for(let i=ids.length-1;i>=0;i--){
      const part=state.messagesById[ids[i]]?.parts.findLast(p=>p.type==="a2ui-surface");
      if(part?.type==="a2ui-surface")return part.surfaceId;
    }
    return "";
  });
  useEffect(()=>{
    const model=processor.getSurface(surfaceId)?.model;
    if(!model){inspect("");return}
    const update=()=>inspect(JSON.stringify(model.getSnapshot(),(key,value)=>
      /pass|secret|token|api.?key|email|phone|cardnumber/i.test(key)?"[hidden]":value,2));
    update();
    return model.subscribe("/",update);
  },[processor,surfaceId,inspect]);
  useToolAction({name:"reserveSeats",description:"Simulate a reservation for one to four people",requiresApproval:true,
    parameters:{type:"object",properties:{seats:{type:"integer",minimum:1,maximum:4}},required:["seats"],additionalProperties:false},
    execute:({seats})=>({status:"reserved",seats:seats??0})});
  return null;
}
function Empty(){
  return <div className="empty"><BrandMark/><h2>What would you like to try?</h2><p>Pick a scenario above or write a message.</p></div>;
}
const slots={ChatHeader:Booking,ComposerInput:PromptInput,EmptyState:Empty};
const catalogs=[analytics];
type Props=ComponentProps<typeof OmniChat>;
function Select({title,value,options,change}:{title:string;value:string;options:string[];change:(v:string)=>void}){
  return <label>{title}<select value={value} onChange={e=>change(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select></label>
}
export function Playground(){
  const initial=useSearchParams().get("example");
  const mode=useTheme();
  const [connection,setConnection]=useState<Connection>(empty);
  const [local,setLocal]=useState(false);
  const [status,setStatus]=useState("Checking connection…");
  const [lab,toggle]=useState(false);
  const [generation,reset]=useState(0);
  const [prompt,send]=useState<{text:string}|null>(()=>initial==="analytics"?{text:prompts[3][1]}:initial&&gallery.some(e=>e.slug===initial)?{text:promptFor(initial)}:null);
  const [display,layout]=useState("embedded");
  const [canvas,view]=useState("inline");
  const [theme,setTheme]=useState("site");
  const [motion,preset]=useState("fluid");
  const siteAccent=useAccent();
  const [customHue,setCustomHue]=useState<number>();
  const accent=customHue??siteAccent.hue;
  const [model,readModel]=useState("");
  const [events,record]=useState<string[]>([]);
  const [surface,inspect]=useState<unknown[]>([]);
  const [busy,setBusy]=useState(false);
  const token=useRef("");
  useEffect(()=>{
    if(!busy)return;
    signal("busy");
    return ()=>signal("done");
  },[busy]);
  const change=useCallback((next:Connection)=>{
    token.current=next.token;setConnection(next);setStatus("");
  },[]);
  const check=useCallback(async(signal?:AbortSignal)=>{
    setStatus("Checking connection…");
    try{
      const response=await fetch("/api/health",{signal:signal??AbortSignal.timeout(10000),cache:"no-store",headers:{"X-Connection":token.current}});
      if(signal?.aborted)return;
      const data=response.ok?await response.json():null;
      setLocal(response.status!==404 && data?.local!==false);
      if(data?.ready)change({token:token.current,model:data.model});
      else{setConnection(empty);setStatus(data?.status?"No active model.":"")}
    }catch{if(!signal?.aborted){setStatus("Backend unavailable.");setConnection(empty)}}
  },[change]);
  useEffect(()=>{
    const abort=new AbortController();
    const timer=setTimeout(()=>check(abort.signal),0);
    const clear=()=>{
      if(token.current)void fetch("/api/providers/connect",{method:"DELETE",headers:{"X-Connection":token.current},keepalive:true}).catch(()=>undefined);
      token.current="";
    };
    window.addEventListener("pagehide",clear);
    return ()=>{clearTimeout(timer);abort.abort();clear();window.removeEventListener("pagehide",clear)};
  },[check]);
  const transport=useMemo(()=>{
    const adapter=createAGUIAdapter({url:"/api/agent/orchestrator",envelopeUrl:"/api/a2ui/action",timeoutMs:125000,
      fetch:async(url,init)=>{
        const signal=init.signal as AbortSignal;
        const mocked=!connection.model;
        // Only the action name and source identifiers are needed for simulated submissions.
        const data=JSON.parse(init.body);
        if(data.envelope?.action){
          data.envelope.action.context={};delete data.envelope.action.userMessage;
          delete data.metadata;
        }
        const response=mocked?simulate(init.body,signal):await fetch(url,{...init,signal,headers:{...init.headers,"X-Connection":connection.token},body:JSON.stringify(data)});
        if(!response.ok && url.includes("orchestrator"))throw new Error("Model unavailable");
        if(!response.body || !url.includes("orchestrator"))return response;
        // Observe event names only. Forward the original bytes without buffering the reply.
        const decoder=new TextDecoder();
        let pending="";
        const stream=response.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
          transform(bytes,controller){
            const lines=(pending+decoder.decode(bytes,{stream:true})).split("\n");
            pending=lines.pop()??"";
            const names=lines.flatMap(line=>{
              const match=/^data:.*?"type"\s*:\s*"([A-Z_]+)"/.exec(line);
              return match?[match[1]]:[];
            });
            if(names.length)record(old=>[...names.reverse(),...old].slice(0,60));
            controller.enqueue(bytes);
          }
        }));
        return new Response(stream,{headers:response.headers});
      }});
    return {...adapter,async *send(req:Parameters<typeof adapter.send>[0]){
      setBusy(true);
      try{
        for await(const event of adapter.send(req)){
          if(event.type==="a2ui")inspect(old=>[event.payload,...old].slice(0,12));
          if(event.type==="error"&&connection.model){setConnection(empty);setStatus("Live run interrupted. Retry to reconnect.")}
          yield event;
        }
      }catch(error){
        if(!req.signal?.aborted&&connection.model){setConnection(empty);setStatus("Live run interrupted. Retry to reconnect.")}
        throw error;
      }finally{setBusy(false)}
    }};
  },[connection]);
  return <div className="work playground">
    <div className="workhead"><div><span className="eyebrow">Interactive demo</span><h1>Playground</h1></div>
      <div className="flexrow">{local&&<Connect connection={connection} change={change}/>}
      <Button variant="outline" aria-expanded={lab} onClick={()=>toggle(!lab)}><SlidersHorizontal/>Advanced lab</Button>
      <button title="Clear conversations" aria-label="Clear conversations" className="icon" onClick={()=>{send(null);reset(n=>n+1);record([]);inspect([])}}><Trash2/></button></div>
    </div>
    <div className="notice" role="status">{connection.model?<><i className="online"/> Live · {connection.model}</>:<>
      <strong>Mock mode</strong><span>{status} fork the repo and configure backend to test it in action</span>
      <a href={repo+"/fork"}>Fork repository <ArrowUpRight size={13}/></a><Link href="/docs/demo-setup">Setup guide</Link>
      <button onClick={()=>check()}><RefreshCw size={13}/>Retry connection</button></>}</div>
    <div className="scenarios">{prompts.map(([label,text])=><button key={label} disabled={busy} onClick={()=>send({text})}>{label}</button>)}
      <select aria-label="Basic Catalog examples" value="" disabled={busy} onChange={e=>send({text:promptFor(e.target.value)})}>
        <option value="" disabled>All {gallery.length} examples</option>{gallery.map(e=><option value={e.slug} key={e.slug}>{e.name}</option>)}
      </select></div>
    <div className="lab">
      <section className="chat pane">
        <Inspect value={readModel}><Prompt value={prompt}><OmniChat key={generation} title="OmniChatKit" transport={transport} display={display as Props["display"]}
          sessionStorage={{mode:"memory"}} sessionVariant="inline-sheet" components={slots} a2uiCatalogs={catalogs}
          a2uiCanvasMode={canvas as Props["a2uiCanvasMode"]} motionPreset={motion as Props["motionPreset"]}
          theme={{mode:(theme==="site"?mode:theme) as "dark"|"light"|"high-contrast",seed:accentSeed(accent)}}
          defaultOpen urlPolicy={mediaPolicy} host={<div className="empty">Application workspace</div>}/>
        </Prompt></Inspect>
      </section>
      {lab&&<aside className="pane inspector"><h2>Advanced lab</h2>
        <Select title="Layout" value={display} change={v=>{send(null);layout(v)}} options={["embedded","floating","sheet","drawer","inline-sheet","inline-drawer"]}/>
        <Select title="Surface" value={canvas} change={view} options={["inline","docked","tabs","modal"]}/>
        <Select title="Theme" value={theme} change={setTheme} options={["site","dark","light","high-contrast"]}/>
        <Select title="Motion" value={motion} change={preset} options={["fluid","snappy","minimal","none"]}/>
        <label>Accent<input type="range" value={accent} min="0" max="359" onChange={e=>setCustomHue(Number(e.target.value))}/></label>
        <p>Use Edit or Regenerate on a message to branch. Try Approval to review a tool call.</p>
        <details open><summary>Surface data</summary><pre>{model||"No active surface"}</pre></details>
        <details open><summary>A2UI messages</summary><pre>{surface.length?JSON.stringify(surface,null,2):"Waiting for a surface"}</pre></details>
        <details open><summary>AG-UI stream events</summary><pre>{events.join("\n")||"Waiting for a prompt"}</pre></details>
      </aside>}
    </div>
  </div>;
}
