import {Suspense} from "react";
import {notFound} from "next/navigation";
import {GuideView} from "@/components/guide-view";
import {GuideWaiting} from "@/components/guide-waiting";
import {guideList} from "@/lib/guide-source";

export const metadata={title:"Developer guides"};
export const generateStaticParams=()=>guideList.map(({slug})=>({slug}));
export default function Doc({params}:{params:Promise<{slug:string}>}){
  // Every guide shares this placeholder, so it is ready before a link is clicked.
  return <div className="guide"><Suspense fallback={<GuideWaiting/>}>
    {params.then(({slug})=>{
      if(!guideList.some(guide=>guide.slug===slug))notFound();
      return <GuideView slug={slug}/>;
    })}
  </Suspense></div>;
}
