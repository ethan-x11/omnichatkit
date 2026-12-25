import {createApiSessionAdapter,createMemorySessionAdapter,type SessionStorageAdapter} from "omnichatkit/core";
import type {useOmniChat} from "omnichatkit";

export type Processor=ReturnType<typeof useOmniChat>["processor"];

/** Chats go to the backend while it runs. The others last until the page closes. */
export function createStorage(){
  const memory=createMemorySessionAdapter();
  const saved=createApiSessionAdapter({baseUrl:"/api/sessions"});
  // A chat stays where it began, so a backend that starts or stops does not interrupt it.
  const home=(id:string)=>id.startsWith("memory_")?memory:saved;
  let processor:Processor|undefined;
  return {
    attach(next:Processor){processor=next},
    adapter:(live:boolean):SessionStorageAdapter=>({
      mode:"custom",
      list:query=>(live?saved:memory).list(query),
      create:(session,key)=>(live?saved:memory).create(session,key),
      async get(id){
        const snapshot=await home(id).get(id);
        // OmniChatKit restores the messages only. Draw their interfaces before they appear.
        for(const {componentsById,...surface} of snapshot?.surfaces??[]){
          if(!processor?.getSurface(surface.surfaceId))
            processor?.process({version:"1.0",createSurface:{...surface,components:[...componentsById.values()]}});
        }
        return snapshot;
      },
      update:(id,...rest)=>home(id).update(id,...rest),
      delete:(id,...rest)=>home(id).delete(id,...rest),
      appendMessages:(id,...rest)=>home(id).appendMessages(id,...rest),
    }),
  };
}
