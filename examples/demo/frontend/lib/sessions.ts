import {createApiSessionAdapter,createMemorySessionAdapter,getActiveThread,type SessionStorageAdapter} from "omnichatkit/core";
import type {useOmniChat} from "omnichatkit";
import {gallery,promptFor} from "./simulation";

export type Runtime=Pick<ReturnType<typeof useOmniChat>,"processor"|"store">;

/** "Build a support dashboard" asks for a "Support dashboard". */
function subject(asked:string){
  const example=gallery.find(({slug})=>promptFor(slug)===asked);
  const name=example?.name??asked.replace(/^(?:please )?(?:build|create|design|draw|make|show)(?: me)?(?: an?| the)? /i,"").replace(/^./u,letter=>letter.toUpperCase());
  return name.length>40?name.slice(0,39).trimEnd()+"…":name||"Interface";
}

/** Names each interface after the message that asked for it. Its own ID means nothing to people. */
function surfaceTitles(store:Runtime["store"]){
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
  const saved=createApiSessionAdapter({baseUrl:"/api/sessions"});
  // A chat stays where it began, so a backend that starts or stops does not interrupt it.
  const home=(id:string)=>id.startsWith("memory_")?memory:saved;
  let runtime:Runtime|undefined;
  return {
    attach(next:Runtime){runtime=next},
    surfaceTitle:(id:string)=>runtime&&surfaceTitles(runtime.store).get(id)||"Interface",
    adapter:(live:boolean):SessionStorageAdapter=>({
      mode:"custom",
      list:query=>(live?saved:memory).list(query),
      create:(session,key)=>(live?saved:memory).create(session,key),
      async get(id){
        const snapshot=await home(id).get(id);
        // OmniChatKit restores the messages only. Draw their interfaces before they appear.
        for(const {componentsById,...surface} of snapshot?.surfaces??[]){
          if(!runtime?.processor.getSurface(surface.surfaceId))
            runtime?.processor.process({version:"1.0",createSurface:{...surface,components:[...componentsById.values()]}});
        }
        return snapshot;
      },
      update:(id,...rest)=>home(id).update(id,...rest),
      delete:(id,...rest)=>home(id).delete(id,...rest),
      appendMessages:(id,...rest)=>home(id).appendMessages(id,...rest),
    }),
  };
}
