import type {ReactNode} from "react";
import {protocols,type Protocol} from "@/lib/protocols";

/** Links a protocol's name to its official site. */
export function ProtocolLink({to,children=to}:{to:Protocol;children?:ReactNode}){
  return <a className="protocol" href={protocols[to]}>{children}</a>;
}
