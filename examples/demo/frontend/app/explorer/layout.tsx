import {Suspense,type ReactNode} from "react";
import {ExplorerFrame} from "@/components/explorer";
export default function Layout({children}:{children:ReactNode}){
  return <Suspense fallback={<p>Loading exports…</p>}><ExplorerFrame>{children}</ExplorerFrame></Suspense>
}
