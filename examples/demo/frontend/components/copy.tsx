"use client";
import {Check, Copy} from "lucide-react";
import {useState} from "react";
import {signal} from "@/lib/companion";
export function CopyButton({text}:{text:string}){
  const [status,set]=useState("Copy");
  return <button className="icon" aria-label={status} title={status} onClick={async()=>{
    try {await navigator.clipboard.writeText(text); set("Copied"); signal("copied")}
    catch {set("Select and copy manually")}
    setTimeout(()=>set("Copy"),1800);
  }}>{status==="Copied"?<Check/>:<Copy/>}</button>
}
