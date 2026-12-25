"use client";
import {defineCatalog, type Component} from "omnichatkit/a2ui";
import schema from "@/generated/analytics.json";

function Analytics({item}:{item:Readonly<Component>}){
  const data=Array.isArray(item.data)?item.data.slice(0,30).flatMap(x=>
    x && typeof x==="object" && "label" in x && typeof x.label==="string" && typeof x.value==="number"
      ?[{label:x.label,value:x.value}]:[]):[];
  if(!data.length)return <p>Chart data unavailable.</p>;
  const total=data.reduce((a,x)=>a+Math.abs(x.value),0)||1;
  const color=(i:number)=>`oklch(70% .14 calc(var(--oc-seed-h) + ${i*65}))`;
  const gauge=item.component==="RiskGauge";
  const table=item.component==="DataTable";
  const bars=item.component==="BarChart",waterfall=bars||item.component==="WaterfallChart";
  // Every bar starts at zero. A waterfall step starts where the one before it ended.
  const levels=data.map((x,i)=>bars?x.value:data.slice(0,i+1).reduce((n,x)=>n+x.value,0));
  const min=Math.min(0,...levels),range=Math.max(0,...levels)-min||1;
  const stops=data.map((x,i)=>color(i)+" 0 "+100*data.slice(0,i+1).reduce((n,row)=>n+Math.abs(row.value),0)/total+"%");
  const score=Math.max(0,Math.min(data[0].value,100));
  return <section className="widget"><strong>{String(item.title)}</strong>
    <div>{!table && !waterfall && <i style={{background:`conic-gradient(${gauge?color(0)+" "+score+"%, #8883 0":stops.join(",")})`}}/>}
    <table><tbody>{data.map((x,i)=><tr key={i}>
      <th>{!table&&!waterfall&&<b style={{background:color(i)}}/>}{x.label}</th>
      {waterfall&&<td className="waterfall"><span style={{marginLeft:100*(Math.min(levels[i],levels[i]-x.value)-min)/range+"%",width:100*Math.abs(x.value)/range+"%",background:color(x.value>0?0:2)}}/></td>}
      <td>{x.value.toLocaleString("en-US")}{gauge&&"%"}</td>
    </tr>)}</tbody></table></div>
  </section>
}
export const analytics=defineCatalog({catalogId:schema.catalogId,schema,
  components:Object.fromEntries(Object.keys(schema.components).map(key=>[key,(item:Readonly<Component>)=><Analytics item={item}/>]))});
