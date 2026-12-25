import {Suspense} from "react";
import Link from "next/link";
import {notFound} from "next/navigation";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import {createHighlighter} from "shiki";
import type {Element} from "hast";
import guides from "@/generated/guides.json";
import {CopyButton} from "@/components/copy";
import {GuideWaiting} from "@/components/guide-waiting";
import {anchor} from "@/lib/guides";

export const metadata={title:"Developer guides"};
export const generateStaticParams=()=>guides.map(({slug})=>({slug}));
const languages=["tsx","ts","json","bash","sh","js","css","html","python","shell"];
const colors=createHighlighter({langs:languages,themes:["github-dark"]});
function href(url=""){
  if(url.startsWith("../../README"))return "/";
  if(url.startsWith("../README"))return "/docs";
  if(url.startsWith("../../"))return "https://github.com/ethan-x11/omnichatkit/blob/main/"+url.slice(6);
  return url.replace(/^(?:\.\/)?([\w-]+)\.md/,"/docs/$1");
}
export default function Doc({params}:{params:Promise<{slug:string}>}){
  // Every guide shares this placeholder, so it is ready before a link is clicked.
  return <Suspense fallback={<GuideWaiting/>}>
    {params.then(({slug})=><Guide slug={slug}/>)}
  </Suspense>;
}
async function Guide({slug}:{slug:string}){
  "use cache";
  const idx=guides.findIndex(g=>g.slug===slug);
  if(idx<0)notFound();
  const {body}=guides[idx];
  const highlighter=await colors;
  const headings=[...body.replace(/```[^]*?```/g,"").matchAll(/^## (.+)$/gm)].map(m=>m[1]);
  function id(node?:Element){return anchor(body.split("\n")[(node?.position?.start.line??1)-1])}
  return <div className="guide">
    <article className="prose">
      <Markdown remarkPlugins={[gfm]} components={{
        h2:({node,children})=><h2 id={id(node)}>{children}</h2>,h3:({node,children})=><h3 id={id(node)}>{children}</h3>,
        h4:({node,children})=><h4 id={id(node)}>{children}</h4>,
        a:({href:url,children})=><a href={href(url)}>{children}</a>,
        table:({children})=><div className="overflow-x-auto"><table>{children}</table></div>,
        pre:({node})=>{
          const child=node?.children[0] as Element;
          const text=child.children[0];
          const code=text?.type==="text"?text.value.trimEnd():"";
          const lang=String(child.properties.className??"").replace("language-","");
          const html=highlighter.codeToHtml(code,{lang:languages.includes(lang)?lang:"text",theme:"github-dark"});
          return <div className="codebox"><div>{lang||"Code"} <CopyButton text={code}/></div><section dangerouslySetInnerHTML={{__html:html}}/></div>
        }
      }}>{body}</Markdown>
      <nav>{idx>0&&<Link href={"/docs/"+guides[idx-1].slug}>← {guides[idx-1].title}</Link>}
        {idx<guides.length-1&&<Link href={"/docs/"+guides[idx+1].slug}>{guides[idx+1].title} →</Link>}</nav>
    </article>
    <aside className="directory toc"><h3>On this page</h3>{headings.map(h=><a key={h} href={"#"+anchor(h)}>{h.replaceAll("`","")}</a>)}</aside>
  </div>
}
