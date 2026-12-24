import {Suspense} from "react";
import {Playground} from "@/components/playground";
export const metadata={title:"Playground"};
export default function Page(){
  return <Suspense fallback={<div className="wrap">Loading playground…</div>}><Playground/></Suspense>;
}
