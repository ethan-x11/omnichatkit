"use client";

import Link from "next/link";
import {X} from "lucide-react";
import {useEffect,useState} from "react";
import {findSections,sections,type Section} from "@/lib/guides";
import type {Tip} from "@/lib/companion-tips";

type Props={id:string;tips:Tip[];full:boolean;close():void;quiet:boolean;setQuiet(value:boolean):void;tuck():void};

function Finder({close}:{close:()=>void}){
  const [query,set]=useState("");
  const [index,fill]=useState<Section[]|"failed">();
  useEffect(()=>{
    let current=true;
    // The guides are large, so load them only for people who open the note.
    import("@/generated/guides.json").then(
      guides=>{if(current)fill(sections(guides.default))},
      error=>{console.warn("Guide search could not be loaded.",error);if(current)fill("failed")});
    return ()=>{current=false};
  },[]);
  const asked=query.trim().length>1;
  const found=asked&&Array.isArray(index)?findSections(index,query):[];
  return <form role="search" onSubmit={event=>event.preventDefault()}>
    <label>What are you looking for?
      <input type="search" autoComplete="off" placeholder="For example, save chat history" value={query} onChange={event=>set(event.target.value)}/></label>
    {found.length>0&&<ul>{found.map(section=><li key={section.href}>
      <Link href={section.href} onClick={close}>{section.heading}<small>{section.guide}</small></Link></li>)}</ul>}
    <p role="status">{!asked?"":index==="failed"?<>Search is unavailable. <Link href="/docs" onClick={close}>Browse the guides</Link></>
      :!index?"Looking…":found.length?<span className="sr-only">{found.length} matching sections</span>
      :<>Nothing matches that. Try fewer words, or <Link href="/docs" onClick={close}>browse the guides</Link>.</>}</p>
  </form>;
}

export function CompanionNote({id,tips,full,close,quiet,setQuiet,tuck}:Props){
  const [turn,next]=useState(0);
  const tip=tips[turn%tips.length];
  return <section id={id} className="companion-note" aria-label="Suggestions">
    <button className="icon" aria-label="Close suggestions" onClick={close}><X/></button>
    <h2>{tip.title}</h2><p>{tip.text}</p>
    {(tip.links||tips.length>1)&&<div className="companion-note-row">
      {tips.length>1&&<button onClick={()=>next(turn+1)}>Next tip</button>}
      {tip.links?.map(([label,href])=><Link key={href} href={href} onClick={close}>{label}</Link>)}
    </div>}
    {full&&<><Finder close={close}/>
      <footer><button aria-pressed={quiet} onClick={()=>setQuiet(!quiet)}>{quiet?"Show tips on their own":"Only show tips when I click"}</button>
        <button onClick={tuck}>Tuck away</button></footer></>}
  </section>;
}
