"use client";
import {useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Search} from "lucide-react";
import {guideList} from "@/lib/guide-source";
import {useGuides} from "@/lib/use-guides";
export function DocsSearch(){
  const path=usePathname();
  const [query,set]=useState("");
  const search=query.toLowerCase().trim();
  const {guides,retry}=useGuides(!!search);
  const missing=guides?.filter(g=>!g.body).length;
  // Titles can be searched before the guides have arrived, and without them.
  const hits=(guides??guideList.map(g=>({...g,body:""}))).filter(g=>(g.body||g.title).toLowerCase().includes(search));
  return <aside className="directory docs-nav">
    <label className="search"><Search size={16}/><input type="search" placeholder="Search guides" value={query} onChange={e=>set(e.target.value)}/></label>
    <h3>{!search?"Documentation":guides?hits.length+" matches":"Searching…"}</h3>
    {search&&!!missing&&<p role="alert">{missing===guideList.length?"The guides":"Some guides"} could not be loaded from GitHub, so only their titles were searched. <button onClick={retry}>Try again</button></p>}
    {hits.map(g=>{
      const at=g.body.toLowerCase().indexOf(search);
      return <Link key={g.slug} aria-current={path==="/docs/"+g.slug?"page":undefined} href={"/docs/"+g.slug}>{g.title}
        {search&&g.body&&<small>…{g.body.slice(Math.max(0,at-23),at+60)}…</small>}</Link>
    })}
  </aside>;
}
