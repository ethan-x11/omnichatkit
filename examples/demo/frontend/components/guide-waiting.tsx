"use client";
import {useLayoutEffect} from "react";

/** Shown while a guide loads. A link's #section is looked up as soon as this appears, so look again once the guide has replaced it. */
export function GuideWaiting(){
  useLayoutEffect(()=>()=>queueMicrotask(()=>{
    // Next.js keeps earlier guides in the page, hidden, and they can use the same ids.
    const section=[...document.querySelectorAll(".prose [id]")]
      .find(element=>"#"+element.id===location.hash&&element.getClientRects().length);
    section?.scrollIntoView({behavior:"instant"});
  }),[]);
  return <div className="guide"><article className="prose waiting"><p role="status" className="sr-only">Loading guide…</p></article></div>;
}
