import Link from "next/link";
import {DocsSearch} from "@/components/docs-search";
import guides from "@/generated/guides.json";
export const metadata={title:"Documentation"};
export default function Docs(){
  return <div className="work columns docs">
    <DocsSearch/>
    <article className="reference"><span className="eyebrow">OmniChatKit / v1.0.0</span>
      <h1>Documentation</h1><p>Install the React library, connect your backend, and build interactive agent experiences.</p>
      {["Get started","Workflows","API reference"].map((label,i)=><section key={label}><h3>{label}</h3>
        <div className="symbols">{guides.slice([0,2,10][i],[2,10,16][i]).map(g=><Link key={g.slug} href={"/docs/"+g.slug}>{g.title}<small>↗</small></Link>)}</div>
      </section>)}
    </article>
  </div>
}
