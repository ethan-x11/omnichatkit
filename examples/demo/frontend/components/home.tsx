"use client";
import {ArrowRight, ArrowDown, ArrowUpRight, Box, Braces, Workflow, PanelsTopLeft, MessagesSquare, GitBranch, ShieldCheck} from "lucide-react";
import {motion} from "motion/react";
import dynamic from "next/dynamic";
import {useEffect,useState,useSyncExternalStore} from "react";
import Link from "next/link";
import {Button} from "./ui/button";
import {Brand,repo} from "./shell";
import {InkTrail} from "./ink-trail";
import {Doodles,Poster,Underline} from "./doodles";
import {CopyButton} from "./copy";
import {protocols} from "@/lib/protocols";
import {ProtocolLink} from "./protocol-link";

const Sculpture=dynamic(()=>import("./sculpture"),{ssr:false});
const GallerySample=dynamic(()=>import("./sample").then(m=>m.Sample));
const features=[
  [MessagesSquare,"Streaming Markdown","Follow a response as it arrives. Stop it, edit your prompt, or regenerate an answer.","01-getting-started"],
  [PanelsTopLeft,"Generative UI","Render forms, dashboards, and interactive cards directly from A2UI 1.0 messages.","05-a2ui-surfaces"],
  [Workflow,"Tool activity","Show the inputs, progress, and results of server and browser tools.","04-tools-and-approvals"],
  [ShieldCheck,"Human approval","Let people review, edit, or reject a tool call before it runs.","04-tools-and-approvals"],
  [GitBranch,"Conversation branches","Explore another answer while keeping the original thread intact.","03-sessions-and-models"],
  [Box,"Flexible layouts","Switch between six layouts, from an embedded workspace to a floating assistant.","02-layouts-and-theming"],
] as const;
const layers:[title:string,text:React.ReactNode][]=[
  ["Your React app","Mount a complete chat or compose your own experience with hooks and UI primitives."],
  ["OmniChatKit",<>Manage messages, sessions, streaming, tool approval, and <ProtocolLink to="A2UI"/> rendering in one runtime.</>],
  ["Transport",<>Choose <ProtocolLink to="AG-UI"/>, A2A, MCP, or Classic to connect the same interface to your agent.</>],
  ["Your agents","Run inference and tools on your server. The demo uses FastAPI and LangGraph."],
];
const install="npm install omnichatkit";
const snippet=`"use client";
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

const transport = createAGUIAdapter({ url: "/api/chat" });

export default function Chat() {
  return <OmniChat transport={transport} />;
}`;
function Reveal({children}:{children:React.ReactNode}){
  return <motion.section className="wrap chapter" initial={{y:20}} whileInView={{y:0}} viewport={{once:true}} transition={{duration:.65}}>{children}</motion.section>
}
const phrases=[
  ["Chat UI",1],["Session Management",.59],["Generative UI",.91],
  ["Tool Approvals",.84],["Model Selection",.77],["Streaming Markdown",.59],
] as const;

function Headline({paused}:{paused:boolean}){
  const [index,select]=useState(0);
  const [leaving,leave]=useState(false);
  useEffect(()=>{
    if(paused)return;
    const timer=setTimeout(()=>{
      if(leaving)select(current=>(current+1)%phrases.length);
      leave(!leaving);
    },leaving?330:3050);
    return ()=>clearTimeout(timer);
  },[paused,leaving]);
  const [phrase,scale]=phrases[index];
  return <h1 aria-label="Chat UI for AI Agents">
    <span className="rotating" aria-hidden key={phrase} data-leaving={leaving&&!paused}>
      {Array.from(phrase,(char,i)=><span key={i} style={{fontSize:scale+"em",animationDelay:(leaving?(phrase.length-i)*12:i*46)+"ms"}}>{char}</span>)}
    </span>
    <span className="fixed-line" aria-hidden>for <span className="hand">AI Agents<Underline/></span></span>
  </h1>
}

function listenMotion(update:()=>void){
  const media=matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change",update);
  return ()=>media.removeEventListener("change",update);
}

export function Home(){
  const [layer,select]=useState(1);
  const reduced=useSyncExternalStore(listenMotion,()=>matchMedia("(prefers-reduced-motion: reduce)").matches,()=>false);
  return <>
    <InkTrail paused={reduced}/>
    <section className="hero">
      <div className="wrap stage">
        <div className="art" aria-hidden>
          <Poster/>
          <Doodles/>
          <Sculpture paused={reduced}/>
        </div>
        <div className="intro">
          <Headline paused={reduced}/>
          <p>Stream a reply, review a tool call, or fill out a form without leaving the conversation.</p>
          <div className="ctas"><Button asChild><Link href="/docs/01-getting-started">Get started <ArrowRight/></Link></Button>
            <Button asChild variant="outline"><Link href="/explorer">Explore package</Link></Button>
          </div>
          <div className="install"><code><span>$</span> {install}</code><CopyButton text={install}/></div>
        </div>
        <div className="footline mono">
          <a href="#features"><ArrowDown size={15}/> Scroll to explore</a>
          <div>React 19 <b/> TypeScript <b/> <ProtocolLink to="A2UI">A2UI 1.0</ProtocolLink> <b/> Apache 2.0</div>
        </div>
      </div>
    </section>
    <div id="features"/>
    <Reveal><GallerySample/></Reveal>
    <Reveal><h2>What you can build</h2>
      <div className="features">{features.map(([Icon,title,body,slug])=><Link key={title} href={"/docs/"+slug}><Icon/><h3>{title}</h3><p>{body}</p><ArrowUpRight/></Link>)}</div>
    </Reveal>
    <Reveal><div className="split"><div><h2>How a request travels</h2><p>{layers[layer][1]}</p></div>
      <div className="layers">{layers.map(([title],i)=><button key={title} aria-pressed={layer===i} onClick={()=>select(i)}><span className="mono">0{i+1}</span>{title}<ArrowRight/></button>)}</div></div>
    </Reveal>

    <Reveal><div className="split"><div><h2>Mount your first chat</h2><p>Connect an <ProtocolLink to="AG-UI"/> endpoint, import the styles and mount the chat.</p>
      <Button asChild><Link href="/docs/01-getting-started">Read the guide <ArrowRight/></Link></Button></div>
      <div className="codebox"><div><Braces size={16}/> Chat.tsx <CopyButton text={snippet}/></div><pre>{snippet}</pre></div></div></Reveal>
    <footer className="wrap"><Brand/><Link href="/explorer">Package Explorer</Link><Link href="/docs">Docs</Link><Link href="/demo">Playground</Link><a href={protocols["A2UI"]}>A2UI ↗</a><a href={protocols["AG-UI"]}>AG-UI ↗</a><a href={repo}>GitHub ↗</a></footer>
  </>
}
