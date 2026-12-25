"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import type {Element} from "hast";
import {CopyButton} from "./copy";
import {GuideWaiting} from "./guide-waiting";
import {guideList,guidePage,loadGuide} from "@/lib/guide-source";
import {anchor} from "@/lib/guides";

function href(url=""){
  if(url.startsWith("../../README"))return "/";
  if(url.startsWith("../README"))return "/docs";
  if(url.startsWith("../../"))return "https://github.com/ethan-x11/omnichatkit/blob/main/"+url.slice(6);
  return url.replace(/^(?:\.\/)?([\w-]+)\.md/,"/docs/$1");
}

function Code({code,lang}:{code:string;lang:string}){
  const [html,set]=useState<string>();
  useEffect(()=>{
    let current=true;
    import("@/lib/highlight").then(({highlight})=>highlight(code,lang)).then(
      html=>{if(current)set(html)},
      error=>console.warn("Code is shown without colors.",error));
    return ()=>{current=false};
  },[code,lang]);
  return <div className="codebox"><div>{lang||"Code"} <CopyButton text={code}/></div>
    {/* The same box as the highlighted code, so nothing moves when the colors arrive. */}
    {html?<section dangerouslySetInnerHTML={{__html:html}}/>
      :<section><pre tabIndex={0} style={{backgroundColor:"#24292e",color:"#e1e4e8"}}><code>{code}</code></pre></section>}
  </div>;
}

export function GuideView({slug}:{slug:string}){
  const [body,show]=useState<string|null>();
  const [asked,ask]=useState(0);
  useEffect(()=>{
    let current=true;
    loadGuide(slug).then(
      body=>{if(current)show(body)},
      error=>{console.warn("The guide could not be loaded.",error);if(current)show(null)});
    return ()=>{current=false};
  },[slug,asked]);
  const idx=guideList.findIndex(g=>g.slug===slug);

  if(body===undefined)return <GuideWaiting/>;
  if(body===null)return <article className="prose"><h1>{guideList[idx].title}</h1>
    <p role="alert">This guide could not be loaded from GitHub. Check your connection, then try again.</p>
    <div className="flexrow"><button className="btn primary" onClick={()=>{show(undefined);ask(asked+1)}}>Try again</button>
      <a href={guidePage(slug)}>Read it on GitHub</a></div>
  </article>;

  const headings=[...body.replace(/```[^]*?```/g,"").matchAll(/^## (.+)$/gm)].map(m=>m[1]);
  const lines=body.split("\n");
  const id=(node?:Element)=>anchor(lines[(node?.position?.start.line??1)-1]);
  return <>
    <article className="prose">
      <Markdown remarkPlugins={[gfm]} components={{
        h2:({node,children})=><h2 id={id(node)}>{children}</h2>,h3:({node,children})=><h3 id={id(node)}>{children}</h3>,
        h4:({node,children})=><h4 id={id(node)}>{children}</h4>,
        a:({href:url,children})=><a href={href(url)}>{children}</a>,
        table:({children})=><div className="overflow-x-auto"><table>{children}</table></div>,
        pre:({node})=>{
          const child=node?.children[0] as Element;
          const text=child.children[0];
          return <Code code={text?.type==="text"?text.value.trimEnd():""} lang={String(child.properties.className??"").replace("language-","")}/>
        }
      }}>{body}</Markdown>
      <nav>{idx>0&&<Link href={"/docs/"+guideList[idx-1].slug}>← {guideList[idx-1].title}</Link>}
        {idx<guideList.length-1&&<Link href={"/docs/"+guideList[idx+1].slug}>{guideList[idx+1].title} →</Link>}</nav>
    </article>
    <aside className="directory toc"><h3>On this page</h3>{headings.map(h=><a key={h} href={"#"+anchor(h)}>{h.replaceAll("`","")}</a>)}</aside>
  </>;
}
