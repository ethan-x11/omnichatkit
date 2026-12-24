"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {Plug,X} from "lucide-react";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {InferenceError,baseUrl,connect,discover,explain,label,servers,type Provider,type Server} from "@/lib/inference";
import {Button} from "./ui/button";

const about:Record<Server,string>={ollama:"Port 11434 by default",lmstudio:"Port 1234 by default",custom:"OpenAI-compatible API"};
export function Connect({provider,change}:{provider:Provider|null;change:(next:Provider|null)=>void}){
  const [open,setOpen]=useState(false);
  const [server,setServer]=useState<Server>();
  const [url,setUrl]=useState("");
  const [key,setKey]=useState("");
  const [model,setModel]=useState("");
  const [models,list]=useState<string[]>([]);
  const [busy,setBusy]=useState<"list"|"connect">();
  const [info,setInfo]=useState("");
  const active=useRef<AbortController>(null);
  const name=useId();
  useEffect(()=>()=>active.current?.abort(),[]);

  async function run(step:"list"|"connect",target:Provider){
    active.current?.abort();
    const abort=active.current=new AbortController();
    const next={...target,url:baseUrl(target.url||servers[target.server].url),key:target.key.trim(),model:target.model.trim()};
    if(!next.url){setInfo("Enter an address that starts with https://. Plain http:// works on this computer only.");return}
    setBusy(step);setInfo("");
    try{
      if(step==="connect"){await connect(next,abort.signal);if(!abort.signal.aborted){change(next);close()}return}
      const found=await discover(next,abort.signal);
      if(abort.signal.aborted)return;
      list(found);
      if(!found.includes(next.model))setModel(found[0]??"");
      setInfo(found.length?"":label(next)+" has no chat models yet. Download one there first.");
    }catch(error){
      if(abort.signal.aborted)return;
      if(!(error instanceof InferenceError))throw error;
      setInfo(explain(error,next));
    }finally{if(active.current===abort)setBusy(undefined)}
  }
  function choose(next:Server){
    const {url}=servers[next];
    setServer(next);setUrl(url);setKey("");setModel("");list([]);setInfo("");
    active.current?.abort();setBusy(undefined);
    if(url)void run("list",{server:next,url,key:"",model:""});
  }
  function show(){
    setOpen(true);
    if(!provider)return;
    setServer(provider.server);setUrl(provider.url);setKey(provider.key);setModel(provider.model);
    void run("list",provider);
  }
  function close(){
    active.current?.abort();
    setOpen(false);setServer(undefined);setUrl("");setKey("");setModel("");list([]);setInfo("");setBusy(undefined);
  }
  function submit(event:FormEvent){
    event.preventDefault();
    if(server)void run(named?"connect":"list",{server,url,key,model});
  }
  const named=!!model.trim();
  const reload=()=>{if(server)void run("list",{server,url,key,model})};
  const status=busy==="connect"?"Connecting. The model may need a moment to load.":busy?"Looking for models…":info;
  return <Dialog.Root open={open} onOpenChange={value=>value?show():close()}>
    <Dialog.Trigger asChild><Button variant="outline"><Plug/>{provider?"Model settings":"Connect model"}</Button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="shade"/><Dialog.Content className="connect">
      <Dialog.Close className="icon" aria-label="Close settings"><X/></Dialog.Close>
      <Dialog.Title>Connect a model</Dialog.Title>
      <Dialog.Description>Your browser talks to the model directly. Nothing is sent through this site.</Dialog.Description>
      <form onSubmit={submit}>
        <fieldset className="servers"><legend className="sr-only">Where the model runs</legend>
          {(Object.keys(servers) as Server[]).map(id=><label key={id}>
            <input type="radio" name={name} checked={server===id} onChange={()=>choose(id)}/><strong>{servers[id].name}</strong><small>{about[id]}</small></label>)}
        </fieldset>
        {server&&<>
          {/* A key belongs to one address. Never carry it over to the next. */}
          <label>Base URL<input type="text" inputMode="url" autoComplete="off" spellCheck={false} value={url} placeholder={servers[server].url||"https://example.com/v1"}
            onChange={event=>{setUrl(event.target.value);setKey("");setModel("");list([]);setInfo("")}}/></label>
          {server!=="ollama"&&<label>{server==="lmstudio"?"API token · if LM Studio asks for one":"API key · optional"}
            <input type="password" autoComplete="off" value={key} onChange={event=>setKey(event.target.value)}/></label>}
          <label>Model{server!=="custom"&&models.length
            ?<select value={model} onChange={event=>setModel(event.target.value)}>{models.map(id=><option key={id}>{id}</option>)}</select>
            :<input list={name+"models"} autoComplete="off" spellCheck={false} placeholder="Model name" value={model} onChange={event=>setModel(event.target.value)}/>}</label>
          <datalist id={name+"models"}>{models.map(id=><option key={id} value={id}/>)}</datalist>
        </>}
        <p role="status">{status}</p>
        {server&&<div className="flexrow">
          {/* Browsers ignore Enter while the first submit button is disabled, so only the useful one submits. */}
          <Button type={named?"submit":"button"} disabled={!!busy||!named}>Connect</Button>
          <Button type={named?"button":"submit"} variant="outline" disabled={!!busy||(server==="custom"&&!url)} onClick={named?reload:undefined}>{models.length?"Refresh models":"Find models"}</Button>
          {provider&&<button type="button" onClick={()=>{change(null);close()}}>Disconnect</button>}</div>}
      </form>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
