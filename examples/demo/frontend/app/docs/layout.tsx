import type {ReactNode} from "react";
import {DocsSearch} from "@/components/docs-search";
// Shared by every guide, so choosing one leaves the list and the search as they are.
export default function Layout({children}:{children:ReactNode}){
  return <div className="work columns docs"><DocsSearch/>{children}</div>
}
