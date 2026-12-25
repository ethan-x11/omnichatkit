"use client";
import {useState} from "react";
import Link from "next/link";
import {ArrowUpRight} from "lucide-react";
import {gallery} from "@/lib/simulation";
import {Preview} from "./preview";
import {ProtocolLink} from "./protocol-link";
const picks=[["Coffee order","coffee-order"],["Flight status","flight-status"],["Form validation","advanced-form-validator"],["Daily schedule","calendar-day"]];
export function Sample(){
  const [slug,set]=useState(picks[0][1]);
  const item=gallery.find(e=>e.slug===slug)!;
  return <div className="split samples"><div>
    <h2>From JSON to a working interface</h2>
    <p>Try an <ProtocolLink to="A2UI">A2UI 1.0</ProtocolLink> surface. Each interaction updates the interface using sample data. Nothing is purchased or sent.</p>
    <div className="sample-tabs">{picks.map(([label,id])=><button key={id} aria-pressed={slug===id} onClick={()=>set(id)}>{label}</button>)}</div>
    <Link className="flexrow textlink" href={"/explorer/examples/"+slug}>View {item.name} JSON <ArrowUpRight size={16}/></Link>
  </div><Preview example={item} key={slug}/></div>
}
