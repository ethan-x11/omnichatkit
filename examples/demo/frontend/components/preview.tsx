"use client";
import {RotateCcw} from "lucide-react";
import {useMemo,useState} from "react";
import {A2UICanvas, OmniChatProvider} from "omnichatkit";
import {A2UIMessageProcessor, CatalogRegistry} from "omnichatkit/a2ui";
import {basicCatalog} from "omnichatkit/a2ui/catalog-basic";
import {createAGUIAdapter} from "omnichatkit/adapters/ag-ui";
import * as UI from "omnichatkit/ui";
import {analytics} from "./analytics";
import {confirmation,mediaPolicy,type Example} from "@/lib/simulation";
import {useAccent,useTheme} from "./shell";
import {accentSeed} from "@/lib/palette";

const transport=createAGUIAdapter({url:"/preview",fetch:async()=>Response.json([])});
export function Preview({example}:{example:Example}){
  const theme=useTheme();
  const seed=accentSeed(useAccent().hue);
  const [version,replay]=useState(0);
  const player=useMemo(()=>{
    const processor=new A2UIMessageProcessor({registry:new CatalogRegistry([basicCatalog,analytics]),
      transport:{async sendProtocolEnvelope(message){
        return confirmation("action" in message?message.action:undefined)
      }}});
    for(const frame of example.messages){
      if(!processor.process(frame))throw new Error("Invalid surface "+example.slug);
    }
    return {processor,id:(example.messages[0].createSurface as {surfaceId:string}).surfaceId,version};
  },[example,version]);
  return <div className="preview" data-example={example.slug}>
    <button className="reset" onClick={()=>replay(v=>v+1)}><RotateCcw size={14}/>Reset preview</button>
    {example.slug==="coffee-order"&&<svg aria-hidden className="coffee" viewBox="0 0 110 100" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 44q33 14 62-1c-3 37-13 42-30 42S19 73 16 44ZM77 49c31-13 25 20-4 20M8 82c17 10 55 18 83 1M21 43q26-8 52-1M34 61q-2 8 8 13"/>
      <path className="steam" d="M35 31c-14-12 10-11-1-24m16 25c-13-12 13-19 0-28m13 26c-7-6 8-11 4-19"/>
    </svg>}
    <OmniChatProvider config={{seed,theme:example.slug==="coffee-order"?"light":theme,transport,urlPolicy:mediaPolicy}}>
      <A2UICanvas key={player.version} processor={player.processor} surfaceId={player.id}/>
    </OmniChatProvider>
  </div>
}

export function Primitive({name}:{name:string}){
  const theme=useTheme();
  const seed=accentSeed(useAccent().hue);
  const [count,add]=useState(0);
  const controls:Record<string,React.ReactNode>={
    Button:<UI.Button onClick={()=>add(count+1)}>Clicked {count} times</UI.Button>,
    Input:<UI.Input aria-label="Name" placeholder="Your name"/>,
    Textarea:<UI.Textarea aria-label="Prompt" placeholder="Write a prompt"/>,
    Checkbox:<UI.Checkbox aria-label="Notifications"/>,
    Switch:<UI.Switch aria-label="Notifications"/>,
    Slider:<UI.Slider aria-label="Volume" defaultValue="60"/>,
  };
  return controls[name]?<div className="preview"><UI.ThemeScope theme={theme} seed={seed}>{controls[name]}</UI.ThemeScope></div>:null;
}
