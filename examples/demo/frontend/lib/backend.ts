import {useCallback,useEffect,useState} from "react";

export type Health={local:boolean;online:boolean;ready:boolean;model:string;provider:string;url:string;problem:string};
export type Backend=Health&{checked:boolean};
const unknown:Backend={checked:false,local:false,online:false,ready:false,model:"",provider:"",url:"",problem:""};
const hosted:Backend={...unknown,checked:true};

async function read(signal:AbortSignal):Promise<Backend|null>{
  try{
    const response=await fetch("/api/health",{cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
    // The proxy hides itself with a 404 when the page is opened from another computer.
    if(response.status===404)return hosted;
    return response.ok?{...unknown,...await response.json(),checked:true}:null;
  }catch{return null}
}

/** Watches the Python backend. Rests while a reply is running, so the answer cannot change halfway through one. */
export function useBackend(busy:boolean,arrived:()=>void){
  const [backend,set]=useState(unknown);
  const [asked,ask]=useState(0);
  const recheck=useCallback(()=>ask(count=>count+1),[]);
  useEffect(()=>{
    if(busy)return;
    const abort=new AbortController();
    let timer=0,running=false;
    const look=async()=>{
      clearTimeout(timer);
      if(document.hidden||running)return;
      running=true;
      const next=await read(abort.signal);
      running=false;
      if(abort.signal.aborted)return;
      // Keep what we know if this site did not answer. A visitor's own connection may have dropped.
      set(old=>{
        const latest=next??(old.checked?old:hosted);
        return JSON.stringify(old)===JSON.stringify(latest)?old:latest;
      });
      if(next?.online)arrived();
      if(!next||next.local)timer=window.setTimeout(look,next?.online?30000:5000);
    };
    timer=window.setTimeout(look,0);
    document.addEventListener("visibilitychange",look);
    window.addEventListener("focus",look);
    return ()=>{
      clearTimeout(timer);abort.abort();
      document.removeEventListener("visibilitychange",look);
      window.removeEventListener("focus",look);
    };
  },[busy,asked,arrived]);
  return {backend,recheck};
}
