import {createApiSessionAdapter,createMemorySessionAdapter,getActiveThread,type SessionStorageAdapter} from "omnichatkit/core";
import type {useOmniChat} from "omnichatkit";
import {gallery,promptFor} from "./simulation";

type Store=ReturnType<typeof useOmniChat>["store"];

/** "Build a support dashboard" asks for a "Support dashboard". */
function subject(asked:string){
  const example=gallery.find(({slug})=>promptFor(slug)===asked);
  const name=example?.name??asked.replace(/^(?:please )?(?:build|create|design|draw|make|show)(?: me)?(?: an?| the)? /i,"").replace(/^./u,letter=>letter.toUpperCase());
  return name.length>40?name.slice(0,39).trimEnd()+"…":name||"Interface";
}

/** Names each interface after the message that asked for it. Its own ID means nothing to people. */
function surfaceTitles(store:Store){
  const names=new Map<string,string>(),used=new Map<string,number>();
  let asked="";
  for(const {role,parts} of getActiveThread(store.getState())){
    if(role==="user")asked=parts.flatMap(part=>part.type==="text"?[part.text]:[]).join(" ").trim();
    for(const part of parts){
      if(part.type!=="a2ui-surface"||names.has(part.surfaceId))continue;
      const name=subject(asked),count=(used.get(name)??0)+1;
      used.set(name,count);
      names.set(part.surfaceId,count>1?`${name} (${count})`:name);
    }
  }
  return names;
}

/** Chats go to the backend while it runs. The others last until the page closes. */
export function createStorage(){
  const memory=createMemorySessionAdapter();
  const saved=createApiSessionAdapter({baseUrl:"/api/sessions",saveSurfaces:true});
  // A chat stays where it began, so a backend that starts or stops does not interrupt it.
  const home=(id:string)=>id.startsWith("memory_")?memory:saved;
  const writes=new Set<Promise<unknown>>();
  // Both versions of the chat have their own provider. These carry the open chat across.
  let current:Store|undefined,open:string|null=null,opening:Store|undefined;

  /** Remembers a write until it ends. The chat itself reports one that fails. */
  function track<T>(write:Promise<T>){
    const done:Promise<unknown>=write.catch(()=>undefined).finally(()=>writes.delete(done));
    writes.add(done);
    return write;
  }

  async function get(id:string){
    // A provider that goes away still saves what was typed last, one write after the other.
    do{
      await Promise.all(writes);
      // The next write in its queue starts before this ends.
      await new Promise(resolve=>setTimeout(resolve));
    }while(writes.size);
    return home(id).get(id);
  }

  async function reopen(store:Store){
    if(!open||opening===store||store.getState().activeSessionId)return;
    opening=store;
    try{
      const snapshot=await get(open);
      // Another chat may have started in the meantime.
      if(snapshot&&current===store&&!store.getState().activeSessionId)store.dispatch({type:"session/load",snapshot});
    }catch(error){
      console.warn("The open chat could not be restored. It is still listed under Sessions.",error);
    }finally{if(opening===store)opening=undefined}
  }

  return {
    /** Returns the cleanup for when this provider goes away. */
    attach(store:Store){
      current=store;
      void reopen(store);
      return ()=>{if(opening!==store)open=store.getState().activeSessionId};
    },
    surfaceTitle:(id:string)=>current&&surfaceTitles(current).get(id)||"Interface",
    adapter:(live:boolean):SessionStorageAdapter=>({
      mode:"custom",
      list:query=>(live?saved:memory).list(query),
      create:(session,key)=>(live?saved:memory).create(session,key),
      get,
      update:(id,...rest)=>track(home(id).update(id,...rest)),
      delete:(id,...rest)=>home(id).delete(id,...rest),
      appendMessages:(id,...rest)=>track(home(id).appendMessages(id,...rest)),
      saveSurfaces:(id,changes)=>track(home(id).saveSurfaces!(id,changes)),
    }),
  };
}
