import {useCallback,useEffect,useState} from "react";
import {loadGuides} from "./guide-source";
import type {Guide} from "./guides";

/** The text of every guide. It is large, so nothing is loaded until someone searches. */
export function useGuides(wanted:boolean){
  const [guides,set]=useState<Guide[]>();
  const [asked,ask]=useState(0);
  const retry=useCallback(()=>{set(undefined);ask(count=>count+1)},[]);
  useEffect(()=>{
    if(!wanted)return;
    let current=true;
    void loadGuides().then(guides=>{if(current)set(guides)});
    return ()=>{current=false};
  },[wanted,asked]);
  return {guides,retry};
}
