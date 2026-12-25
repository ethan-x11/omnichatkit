import type {Guide} from "./guides";

// Only the names are part of the site. The visitor's browser gets each guide from GitHub when it is needed.
// A new guide needs a line here.
export const guideList=[
  {slug:"demo-setup",title:"Run the OmniChatKit demo"},
  {slug:"01-getting-started",title:"Getting started"},
  {slug:"02-layouts-and-theming",title:"Layouts and theming"},
  {slug:"03-sessions-and-models",title:"Sessions, models and input"},
  {slug:"04-tools-and-approvals",title:"Tools and approvals"},
  {slug:"05-a2ui-surfaces",title:"A2UI surfaces and catalogs"},
  {slug:"06-customization-and-headless",title:"Customization, middleware and headless usage"},
  {slug:"07-adapters",title:"Transport adapters"},
  {slug:"08-server-and-macros",title:"Server proxy, macros and inference"},
  {slug:"09-troubleshooting",title:"Troubleshooting"},
  {slug:"10-chat-components",title:"Chat components reference"},
  {slug:"11-hooks",title:"React hooks reference"},
  {slug:"12-ui-primitives",title:"UI primitives reference"},
  {slug:"13-motion",title:"Motion components reference"},
  {slug:"14-a2ui-basic-catalog",title:"A2UI Basic Catalog reference"},
  {slug:"15-core-and-a2ui-engine",title:"Core and A2UI engine reference"},
];

const file=(slug:string)=>slug==="demo-setup"?"examples/demo/README.md":"docs/guides/"+slug+".md";
export const guidePage=(slug:string)=>"https://github.com/ethan-x11/omnichatkit/blob/main/"+file(slug);

const loaded=new Map<string,Promise<string>>();

async function download(slug:string){
  const response=await fetch("https://raw.githubusercontent.com/ethan-x11/omnichatkit/main/"+file(slug),{signal:AbortSignal.timeout(10000)});
  const body=response.ok?(await response.text()).replaceAll("\r",""):"";
  if(!body.trim())throw new Error(`GitHub sent no guide for ${file(slug)} (status ${response.status}).`);
  return body;
}

/** Gets a guide once per visit. A failure is forgotten, so asking again tries again. */
export function loadGuide(slug:string){
  let body=loaded.get(slug);
  if(!body){
    body=download(slug);
    loaded.set(slug,body);
    body.catch(()=>loaded.delete(slug));
  }
  return body;
}

/** All the guides, for searching. One that cannot be loaded has an empty body. */
export async function loadGuides():Promise<Guide[]>{
  return Promise.all(guideList.map(async guide=>({...guide,body:await loadGuide(guide.slug).catch(error=>{
    console.warn("A guide could not be loaded.",error);
    return "";
  })})));
}
