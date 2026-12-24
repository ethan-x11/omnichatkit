"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {Suspense, createContext, useContext, useState, useEffect} from "react";
import {ArrowUpRight, Menu, X} from "lucide-react";
import {MotionConfig, motion} from "motion/react";
import {ThemeSwitch} from "./theme-switch";
import {Button} from "./ui/button";

export const repo = "https://github.com/ethan-x11/omnichatkit";
const Theme = createContext<"light"|"dark">("dark");
export const useTheme = () => useContext(Theme);
const links = [["/","Home"],["/explorer","Package Explorer"],["/docs","Documentation"]];

export function Brand(){
  return <Link className="brand" href="/"><span aria-hidden/>OmniChatKit</Link>;
}

function Navigation(){
  const path=usePathname();
  return <>{links.map(([url,label])=><Link key={url} href={url} aria-current={(url==="/"?path===url:path.startsWith(url))?"page":undefined}>{label}</Link>)}</>;
}

export function Shell({children}:{children:React.ReactNode}){

  const [light,toggle]=useState(false);
  const [open,menu]=useState(false);
  useEffect(()=>{
    const id=requestAnimationFrame(()=>toggle(localStorage.getItem("omni-theme")==="light"));
    return ()=>cancelAnimationFrame(id);
  },[]);
  const mode=light?"light":"dark";
  return <MotionConfig reducedMotion="user"><Theme value={mode}><div className="site" data-theme={mode}>
    <a className="skip" href="#main">Skip navigation</a>
    <header className="top"><div className="wrap bar">
      <Brand/>
      <nav className={open?"open":""} onClick={()=>menu(false)}>
        <Suspense><Navigation/></Suspense>
      </nav>
      <div className="actions">
        <a className="icon github" href={repo} aria-label="GitHub repository"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .6a11.7 11.7 0 0 0-3.7 22.8c.58.1.8-.25.8-.57v-2.2c-3.26.71-3.95-1.38-3.95-1.38-.54-1.35-1.3-1.71-1.3-1.71-1.06-.73.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.74 1.27 3.41.97.1-.75.41-1.27.74-1.56-2.6-.29-5.33-1.29-5.33-5.78 0-1.28.46-2.33 1.21-3.15-.12-.3-.52-1.49.12-3.1 0 0 .98-.32 3.22 1.2a11.3 11.3 0 0 1 5.86 0c2.23-1.52 3.21-1.2 3.21-1.2.64 1.61.24 2.8.12 3.1.76.82 1.21 1.87 1.21 3.15 0 4.5-2.74 5.48-5.35 5.77.42.36.8 1.07.8 2.16v3.24c0 .32.21.68.8.56A11.7 11.7 0 0 0 12 .6Z"/></svg></a>
        <ThemeSwitch light={light} toggle={toggle}/>
        <Button asChild variant="outline"><Link href="/demo">Launch demo <ArrowUpRight/></Link></Button>
        <button aria-label="Navigation" aria-expanded={open} className="icon hamburger" onClick={()=>menu(!open)}>{open?<X/>:<Menu/>}</button>
      </div>
    </div></header>
    <motion.main id="main" initial={{opacity:0.85,y:6}} animate={{opacity:1,y:0}}>{children}</motion.main>
  </div></Theme></MotionConfig>;
}
