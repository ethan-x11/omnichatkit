"use client";
import {useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Search} from "lucide-react";
import guides from "@/generated/guides.json";
export function DocsSearch(){
  const path=usePathname();
  const [query,set]=useState("");
  const search=query.toLowerCase().trim();
  const hits=guides.filter(g=>g.body.toLowerCase().includes(search));
  return <aside className="directory docs-nav">
    <label className="search"><Search size={16}/><input type="search" placeholder="Search guides" value={query} onChange={e=>set(e.target.value)}/></label>
    <h3>{search?hits.length+" matches":"Documentation"}</h3>
    {hits.map(g=>{
      const at=g.body.toLowerCase().indexOf(search);
      return <Link key={g.slug} aria-current={path==="/docs/"+g.slug?"page":undefined} href={"/docs/"+g.slug}>{g.title}
        {search&&<small>…{g.body.slice(Math.max(0,at-23),at+60)}…</small>}</Link>
    })}
  </aside>;
}
