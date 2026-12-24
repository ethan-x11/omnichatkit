"use client";

import {usePathname} from "next/navigation";
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {drive,type Driver} from "@/lib/companion-driver";
import {tipsFor} from "@/lib/companion-tips";
import {CompanionNote} from "./companion-note";
import {Mascot} from "./mascot";
import {useTheme} from "./shell";

type Preferences={quiet:boolean;tucked:boolean};
const offerAfter=6000,retryAfter=3000,closeAfter=10000;

function preferences():Preferences{
  try{
    const saved=JSON.parse(localStorage.getItem("omni-companion")??"{}");
    return {quiet:saved?.quiet===true,tucked:saved?.tucked===true};
  }catch{
    console.warn("Saved companion settings unavailable. Using the defaults.");
    return {quiet:false,tucked:false};
  }
}
// One unasked tip per page. The tab remembers across reloads, and this set covers blocked storage.
const offered=new Set<string>();
function alreadyOffered(path:string){
  try{return offered.has(path)||!!sessionStorage.getItem("omni-tip:"+path)}
  catch{return offered.has(path)}
}
function markOffered(path:string){
  offered.add(path);
  try{sessionStorage.setItem("omni-tip:"+path,"1")}
  catch{console.warn("Tab storage unavailable. Tips may repeat after a reload.")}
}

export default function Companion(){
  const path=usePathname();
  const theme=useTheme();
  const id=useId();
  const root=useRef<HTMLDivElement>(null);
  const host=useRef<HTMLDivElement>(null);
  const pose=useRef<HTMLSpanElement>(null);
  const button=useRef<HTMLButtonElement>(null);
  const driver=useRef<Driver>(null);
  const [saved,save]=useState(preferences);
  const [hidden,hide]=useState(true);
  const [section,read]=useState("");
  // The note belongs to the page it was opened on, so navigation closes it.
  const [note,show]=useState<{path:string;section:string;full:boolean}|null>(null);
  const open=note?.path===path&&!hidden&&!saved.tucked?note:null;
  const isOpen=!!open;

  const close=useCallback(()=>{
    if(root.current?.querySelector(".companion-note")?.contains(document.activeElement))button.current?.focus({preventScroll:true});
    show(null);
  },[]);
  function remember(next:Preferences){
    save(next);
    try{localStorage.setItem("omni-companion",JSON.stringify(next))}
    catch{console.warn("Companion settings could not be saved.")}
  }

  useEffect(()=>{
    const running=drive(host.current!,pose.current!,root.current!,{hidden:hide,section:read});
    driver.current=running;
    return ()=>{running.stop();driver.current=null};
  },[]);
  useEffect(()=>{driver.current?.set({path,open:isOpen,tucked:saved.tucked})},[path,isOpen,saved.tucked]);

  const seenTheme=useRef(theme);
  useEffect(()=>{
    if(seenTheme.current===theme)return;
    seenTheme.current=theme;
    driver.current?.light(theme==="light");
  },[theme]);

  const mayOffer=!hidden&&!saved.quiet&&!saved.tucked&&!isOpen;
  const latestSection=useRef(section);
  useEffect(()=>{latestSection.current=section},[section]);
  useEffect(()=>{
    if(!mayOffer||alreadyOffered(path))return;
    let timer=0;
    const offer=()=>{
      if(!driver.current?.available()){timer=window.setTimeout(offer,retryAfter);return}
      markOffered(path);
      show({path,section:latestSection.current,full:false});
      driver.current.react("wave",1500);
    };
    timer=window.setTimeout(offer,offerAfter);
    return ()=>clearTimeout(timer);
  },[mayOffer,path]);

  useEffect(()=>{
    if(!isOpen)return;
    const full=open?.full;
    const element=root.current!;
    const timer=full?0:window.setInterval(()=>{
      if(!element.querySelector(".companion-note:is(:hover,:focus-within)"))close();
    },closeAfter);
    const key=(event:KeyboardEvent)=>{if(event.key==="Escape")close()};
    const press=(event:PointerEvent)=>{if(full&&!element.contains(event.target as Node))show(null)};
    window.addEventListener("keydown",key);
    window.addEventListener("pointerdown",press);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener("keydown",key);
      window.removeEventListener("pointerdown",press);
    };
  },[isOpen,open?.full,close]);

  return <div ref={root}>
    <div ref={host} className="companion" data-hidden="true" data-mood="calm">
      <button ref={button} aria-expanded={saved.tucked?undefined:isOpen} aria-controls={isOpen?id:undefined}
        aria-label={saved.tucked?"Bring the companion back":"Tips and guide search"} onClick={()=>{
          if(saved.tucked){remember({...saved,tucked:false});driver.current?.react("cheer",1200)}
          else if(open?.full)close();
          else show({path,section,full:true});
        }}>
        <span ref={pose} className="companion-pose"><span className="companion-life"><Mascot/></span></span>
      </button>
    </div>
    {open&&<CompanionNote key={path+open.section} id={id} tips={tipsFor(path,open.section)} full={open.full} close={close}
      quiet={saved.quiet} setQuiet={quiet=>remember({...saved,quiet})} tuck={()=>{remember({...saved,tucked:true});show(null)}}/>}
  </div>;
}
