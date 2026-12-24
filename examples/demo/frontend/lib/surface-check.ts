import {A2UIMessageProcessor,basicCatalogId,validateBasicComponent} from "omnichatkit/a2ui";
import analytics from "@/generated/analytics.json";

export type Frame=Record<string,unknown>;
type Item=Record<string,unknown>&{id:string;component:string};
const operations=["createSurface","updateComponents","updateDataModel"] as const;

const isRecord=(value:unknown):value is Record<string,unknown>=>typeof value==="object"&&value!==null&&!Array.isArray(value);

function knownComponent(value:unknown):value is Item{
  if(!isRecord(value)||typeof value.id!=="string"||typeof value.component!=="string")return false;
  if((value["@catalogId"]??basicCatalogId)===basicCatalogId)return validateBasicComponent(value);
  const {data}=value;
  return value["@catalogId"]===analytics.catalogId&&Object.hasOwn(analytics.components,value.component)
    &&typeof value.title==="string"&&Array.isArray(data)&&data.length>0&&data.length<=30
    &&data.every(row=>isRecord(row)&&typeof row.label==="string"&&Number.isFinite(row.value));
}

function references(item:Item):unknown[]{
  const {children,tabs}=item;
  return [
    ...(Array.isArray(children)?children:isRecord(children)?[children.componentId]:[]),
    ...["child","trigger","content"].flatMap(key=>key in item?[item[key]]:[]),
    ...(Array.isArray(tabs)?tabs.map(tab=>isRecord(tab)?tab.child:undefined):[]),
  ];
}

/** Checks one generated interface and gives it our own surface ID. Returns null if any part of it is unusable. */
export function checkSurface(messages:unknown,surfaceId:string):Frame[]|null{
  if(!Array.isArray(messages)||!messages.length||messages.length>32||!messages.every(isRecord))return null;
  const frames:Frame[]=structuredClone(messages);
  const items=new Map<string,Item>();
  // Never resolves actions or functions here, so nothing the model wrote can run.
  const processor=new A2UIMessageProcessor();
  for(const [index,frame] of frames.entries()){
    const operation=operations.find(name=>name in frame);
    const payload=operation&&frame[operation];
    if(!isRecord(payload)||(operation==="createSurface")!==(index===0))return null;
    if((payload.catalogId??basicCatalogId)!==basicCatalogId)return null;
    payload.surfaceId=surfaceId;
    for(const item of Array.isArray(payload.components)?payload.components:[]){
      if(!knownComponent(item))return null;
      items.set(item.id,item);
    }
    if(!processor.process(frame))return null;
  }
  // The processor accepts missing children because they may still arrive. Here nothing more will.
  if(!items.has("root")||items.size>256)return null;
  for(const item of items.values())if(!references(item).every(id=>typeof id==="string"&&items.has(id)))return null;
  // Bind the data before any component can read it.
  const model=frames.findIndex(frame=>isRecord(frame.updateDataModel)&&!frame.updateDataModel.path);
  if(model>1)frames.splice(1,0,...frames.splice(model,1));
  return frames;
}

/** Finds the JSON in a model's reply. Models like to add reasoning, code fences and small talk around it. */
export function readSurface(reply:string,surfaceId:string){
  const text=reply.replace(/<think>[\s\S]*?<\/think>/g,"");
  const fenced=/```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1]??text;
  for(const [open,close] of ["[]","{}"]){
    const start=fenced.indexOf(open),end=fenced.lastIndexOf(close);
    if(start<0||end<start)continue;
    let value:unknown;
    try{value=JSON.parse(fenced.slice(start,end+1))}catch{continue}
    if(isRecord(value))value=value.messages??[value];
    const frames=checkSurface(value,surfaceId);
    if(frames)return frames;
  }
  return null;
}
