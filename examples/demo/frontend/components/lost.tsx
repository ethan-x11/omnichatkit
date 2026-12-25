"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {ArrowRight} from "lucide-react";
import {Button} from "./ui/button";

// Next.js sends the not-found page along with every other page, so load the drawing only when it shows.
const Mascot=dynamic(()=>import("./mascot").then(m=>m.Mascot));
const four="M76 40Q64 104 38 156Q104 149 178 153M134 96Q138 162 130 232";

// Inked like his gloves, so the digits and the bubble read as one drawing.
function Four(){
  return <svg className="lost-four" viewBox="0 0 214 272" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <g className="lost-rim" strokeWidth="66"><path d={four}/><path d={four} transform="translate(-8 7)"/></g>
    <path d={four} transform="translate(-8 7)" stroke="#10110d" strokeWidth="56"/>
    <path d={four} transform="translate(-7 6)" stroke="var(--site-accent-deep)" strokeWidth="50"/>
    <path d={four} stroke="#10110d" strokeWidth="54"/><path d={four} stroke="#fffdf4" strokeWidth="38"/>
  </svg>;
}

export function Lost(){
  // He studies his map until the pointer, or a finger, finds him.
  const [found,find]=useState(false);
  const timer=useRef(0);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  return <section className="wrap lost">
    <div className="lost-scene" aria-hidden>
      <svg className="lost-trail" viewBox="0 0 900 400" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path className="lost-steps" d="M8 330C70 262 118 372 60 384S2 300 96 340 236 396 330 372 520 330 640 372 812 396 838 330 770 268 776 318 850 356 892 292"/>
        <g className="blink-star"><path d="M52 118q1 22 18 21-17 0-19 21 0-19-18-20 18-2 19-22ZM846 150q1 15 16 15-14 2-14 19-3-17-18-17 16-4 16-17Z"/></g>
        {!found&&<path className="lost-arrow" d="M640 52Q596 40 566 74M566 74l3-19M566 74l18-7"/>}
        <text x="650" y="62" transform="rotate(-4 650 62)">{found?"you found me!":"you are here?"}</text>
      </svg>
      <Four/>
      <div className="lost-bubble" data-mood={found?"cheer":"read"}
        onPointerEnter={()=>{clearTimeout(timer.current);find(true)}}
        onPointerLeave={()=>{timer.current=window.setTimeout(()=>find(false),1400)}}>
        <span className="companion-life"><Mascot map/></span>
      </div>
      <Four/>
    </div>
    <span className="eyebrow">404 / Page not found</span>
    <h1>Lost? <span className="hand">Me too.</span></h1>
    <p>This page doesn&apos;t exist, or it moved without leaving a note. These places are still where I left them.</p>
    <div className="ctas"><Button asChild><Link href="/">Take me home <ArrowRight/></Link></Button>
      <Button asChild variant="outline"><Link href="/docs">Browse the guides</Link></Button></div>
  </section>;
}
