"use client";
import {useState,type ReactNode} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {ArrowUpRight, Braces, Search} from "lucide-react";
import entries from "@/generated/entries.json";
import dashboard from "@/generated/dashboard.json";
import {gallery} from "@/lib/simulation";
import {protocols} from "@/lib/protocols";
import {Primitive,Preview} from "./preview";
import {Button} from "./ui/button";
import {CopyButton} from "./copy";
import {ProtocolLink} from "./protocol-link";

const examples=[...gallery,{slug:"analytics",name:"Support dashboard",description:"Custom analytics catalog · Demo extension",messages:dashboard}];
const guides=["10-chat-components","15-core-and-a2ui-engine","15-core-and-a2ui-engine","14-a2ui-basic-catalog","12-ui-primitives","13-motion","08-server-and-macros"];
const descriptions=["Complete chat, composable components, and React hooks.","Headless message state, sessions, tools and branching.","A2UI 1.0 message processing, schemas and data bindings.","Interactive components for the A2UI Basic Catalog.","Scoped UI primitives for custom chat experiences.","Animation presets, transitions and scrolling.","Server proxy, macro expansion and inference utilities."];
function Code({code}:{code:string}){
  return <div className="codebox"><div><Braces size={16}/>Source<CopyButton text={code}/></div><pre>{code}</pre></div>
}
const route=(name:string)=>"/explorer/"+name;
function useSelection(){
  const key=usePathname().slice(10);
  const item=examples.find(e=>"examples/"+e.slug===key);
  const entry=entries.findLast(e=>key===e.name||key.startsWith(e.name+"/"))??entries[0];
  return {key,item,entry};
}

/** The heading, search and list. Lives in the layout, so choosing an entry leaves the list and the search as they are. */
export function ExplorerFrame({children}:{children:ReactNode}){
  const {item,entry}=useSelection();
  const [query,filter]=useState("");
  const match=(value:string)=>value.toLowerCase().includes(query.trim().toLowerCase());
  const matches=entries.flatMap(e=>e.symbols.filter(s=>match(s.name)).map(s=>({from:e.name,label:s.name})));
  return <div className="work">
    <div className="workhead"><div><span className="eyebrow">omnichatkit / v1</span><h1>Package Explorer</h1></div>
      <label className="search"><Search size={17}/><input type="search" placeholder="Search exports and examples" value={query} onChange={e=>filter(e.target.value)}/></label></div>
    <div className="columns">
      <aside className="directory"><h3>Entry points · {entries.length}</h3>{entries.filter(e=>match(e.name)).map(e=>
        <Link key={e.name} aria-current={!item&&e===entry?"page":undefined} href={route(e.name)}>{e.name}</Link>)}
        {query&&<><h3>Exports · {matches.length}</h3>{matches.map(m=><Link href={route(m.from+"/"+m.label)} key={m.from+m.label}>{m.label}<small>{m.from}</small></Link>)}</>}
        <h3>A2UI Catalog Examples· {gallery.length}</h3>
        {examples.filter(e=>match(e.name+" "+e.slug)).map(e=><div key={e.slug}>{e.slug==="analytics"&&<h3>Custom catalog</h3>}<Link aria-current={item===e?"page":undefined} href={route("examples/"+e.slug)}>{e.name}</Link></div>)}
      </aside>
      {children}
    </div>
  </div>
}

export function Explorer(){
  const {key,item,entry}=useSelection();
  const [types,show]=useState(true);
  const symbol=entry.symbols.find(s=>entry.name+"/"+s.name===key);
  const index=entries.indexOf(entry);
  const css=entry.name.endsWith(".css");
  const guide=guides[index]??(css?"02-layouts-and-theming":"07-adapters");
  const protocol=entry.name.startsWith("omnichatkit/a2ui")?"A2UI":entry.name==="omnichatkit/adapters/ag-ui"?"AG-UI":undefined;
  const example=item??(index===3 && symbol?gallery.find(e=>JSON.stringify(e.messages).includes('"component":"'+symbol.name+'"')):null);
  return <article className="reference">
    {item?<><span className="eyebrow"><ProtocolLink to="A2UI">A2UI 1.0</ProtocolLink> / {item.slug==="analytics"?"Custom":"Basic Catalog"}</span>
      <h2>{item.name}</h2><p>{item.description}</p>
      <Button asChild variant="outline"><Link href={item.slug==="analytics"?"/demo?example=analytics":"/demo?example="+item.slug}>Open in playground <ArrowUpRight/></Link></Button>
      <Preview key={item.slug} example={item}/>
      <Code code={JSON.stringify(item.messages,null,2)}/></>:
    <><Link className="eyebrow" href={route(entry.name)}>{symbol?entry.name:"Entry point"}</Link>
      <h2>{symbol?.name??entry.name}</h2>
      <p>{symbol?.summary||descriptions[index]||(css?"Scoped stylesheet and theme assets.":"Protocol adapter for streaming conversations.")}</p>
      <Link className="textlink" href={"/docs/"+(symbol?.name.startsWith("use")?"11-hooks":guide)}>Read the guide ↗</Link>
      {index===0&&<Link className="textlink" href="/demo">Try live chat ↗</Link>}
      {protocol&&<a className="textlink" href={protocols[protocol]}>About {protocol} ↗</a>}
      <Code code={css?'import "'+entry.name+'";':'import '+(symbol?.typeOnly?'type ':'')+'{ '+(symbol?.name??entry.symbols.find(s=>!s.typeOnly)?.name)+' } from "'+entry.name+'";'}/>
      {symbol?<>{index===4&&<Primitive name={symbol.name}/>}
      {example&&<Preview key={example.slug} example={example}/>}<h3>Declaration</h3><Code code={symbol.signature}/></>:
      !css&&<><div className="symbolsTitle"><h3>Public exports · {entry.symbols.length}</h3><label><input type="checkbox" checked={types} onChange={e=>show(e.target.checked)}/> Include types</label></div>
        <div className="symbols">{entry.symbols.filter(s=>types||!s.typeOnly).map(s=><Link key={s.name} href={route(entry.name+"/"+s.name)}>{s.name}<small>{s.typeOnly?"type":"export"} ↗</small></Link>)}</div></>}
    </>}
  </article>
}
