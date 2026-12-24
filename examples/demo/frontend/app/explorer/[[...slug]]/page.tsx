import {Suspense} from "react";
import {Explorer} from "@/components/explorer";
export const metadata={title:"Package Explorer"};
export default function Page(){
  return <Suspense fallback={<p>Loading exports…</p>}><Explorer/></Suspense>
}
