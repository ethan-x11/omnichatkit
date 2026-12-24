"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {Plug, X} from "lucide-react";
import {useState} from "react";
import {Button} from "./ui/button";

const presets={"Ollama":"http://127.0.0.1:11434/v1","LM Studio":"http://127.0.0.1:1234/v1","Custom":""};
export type Connection={token:string;model:string};
export function Connect({connection,change}:{connection:Connection;change:(c:Connection)=>void}){
  const [open,setOpen]=useState(false);
  const [url,setUrl]=useState(presets.Ollama);
  const [key,setKey]=useState("");
  const [model,setModel]=useState("");
  const [models,list]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [info,setInfo]=useState("");
  function close(){
    setKey("");setInfo("");setOpen(false);
  }
  async function request(op:"test"|"connect"|"disconnect"){
    setBusy(true);setInfo("");
    try{
      const disconnect=op==="disconnect";
      const response=await fetch("/api/providers/"+(op==="test"?"test":"connect"),{
        method:disconnect?"DELETE":"POST",headers:{"Content-Type":"application/json","X-Connection":connection.token},
        body:disconnect?undefined:JSON.stringify({url,key,model}),signal:AbortSignal.timeout(35000)});
      if(disconnect){change({token:"",model:""});close();return}
      const data=await response.json();
      if(!response.ok){setInfo(data.detail||"Connection failed.");return}
      if(op==="test"){list(data.models);setModel(data.models[0]??"");setInfo(data.models.length+" models found.")}
      else{change(data);close()}
    }catch{setInfo("Could not reach the provider. Check the local backend and endpoint.")}
    finally{setBusy(false)}
  }
  return <Dialog.Root open={open} onOpenChange={value=>value?setOpen(true):!busy&&close()}>
    <Dialog.Trigger asChild><Button variant="outline"><Plug/>{connection.model?"Model settings":"Connect model"}</Button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="shade"/><Dialog.Content className="connect">
      <Dialog.Close className="icon" aria-label="Close settings"><X/></Dialog.Close>
      <Dialog.Title>Local model settings</Dialog.Title>
      <Dialog.Description>Use a trusted endpoint. Temporary settings clear on disconnect or refresh.</Dialog.Description>
      <div className="flexrow">{Object.entries(presets).map(([name,value])=><button key={name} onClick={()=>{setUrl(value);setKey("");setModel("");list([])}}>{name}</button>)}</div>
      <label>Base URL<input type="url" value={url} onChange={e=>{setUrl(e.target.value);setKey("");setModel("");list([])}} placeholder="https://example.com/v1"/></label>
      <label>API key · optional<input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)}/></label>
      <label>Model ID<input list="discovered" placeholder="Enter a model or discover models" value={model} onChange={e=>setModel(e.target.value)}/></label>
      <datalist id="discovered">{models.map(id=><option key={id}>{id}</option>)}</datalist>
      <p role="status">{busy?"Connecting…":info}</p>
      <div className="flexrow"><Button variant="outline" disabled={busy||!url} onClick={()=>request("test")}>Discover</Button>
        <Button disabled={busy||!url||!model} onClick={()=>request("connect")}>Connect</Button>
        {connection.model&&<button disabled={busy} onClick={()=>request("disconnect")}>Disconnect</button>}</div>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>
}
