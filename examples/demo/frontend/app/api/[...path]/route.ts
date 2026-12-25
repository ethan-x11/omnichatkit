import type {NextRequest} from "next/server";

const routes=/^(GET health|POST agent\/orchestrator|POST a2ui\/action|(GET|POST) sessions|(GET|PATCH|DELETE) sessions\/\w{1,64}|POST sessions\/\w{1,64}\/messages|PATCH sessions\/\w{1,64}\/surfaces)$/;
// Saved chats use these to refuse outdated changes and to ignore repeated ones.
const forwarded=["Content-Type","If-Match","Idempotency-Key"];

function backendUrl(){
  const value=process.env.OMNI_BACKEND_URL?.trim()||"http://127.0.0.1:8000";
  const url=URL.canParse(value)?new URL(value):null;
  if(!url||!/^https?:$/.test(url.protocol)||url.username||url.password||url.search||url.hash)return "";
  return url.href.replace(/\/+$/,"");
}

async function health(url:string,signal:AbortSignal){
  const offline={local:true,online:false,ready:false,model:"",provider:"",url,problem:""};
  if(!url)return {...offline,problem:"OMNI_BACKEND_URL is not a valid web address."};
  let response:Response;
  try{response=await fetch(url+"/api/health",{redirect:"error",cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(9000)])})}
  catch{return offline}
  const data=response.ok?await response.json().catch(()=>null):null;
  if(data?.status!=="ok")return {...offline,problem:"Another program answered at this address."};
  const text=(value:unknown)=>typeof value==="string"?value:"";
  return {...offline,online:true,ready:data.ready===true,model:text(data.model),provider:text(data.provider)};
}

async function proxy(request:NextRequest,{params}:{params:Promise<{path:string[]}>}){
  const endpoint=(await params).path.join("/");
  const host=request.headers.get("host")??"";
  const origin=request.headers.get("origin");
  const enabled=process.env.OMNI_LOCAL==="1" || process.env.NODE_ENV==="development";
  if(!enabled && endpoint==="health")return Response.json({local:false,online:false});
  if(!enabled || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
    || (origin && origin!=="http://"+host && origin!=="https://"+host)
    || request.headers.get("sec-fetch-site")==="cross-site" || !routes.test(request.method+" "+endpoint)){
    return new Response(null,{status:404});
  }
  const url=backendUrl();
  // Always 200. The page asks every few seconds, and each failure would land in the browser console.
  if(endpoint==="health")return Response.json(await health(url,request.signal),{headers:{"Cache-Control":"no-store"}});
  const body=await request.text();
  if((body||request.method==="POST")&&!request.headers.get("content-type")?.startsWith("application/json")){
    return new Response(null,{status:415});
  }
  if(!url)return Response.json({detail:"OMNI_BACKEND_URL is not a valid web address."},{status:503});
  try{
    const upstream=await fetch(url+"/api/"+endpoint+request.nextUrl.search,{
      method:request.method,redirect:"error",cache:"no-store",...(body&&{body}),
      headers:forwarded.flatMap(name=>{const value=request.headers.get(name);return value?[[name,value] as [string,string]]:[]}),
      signal:AbortSignal.any([request.signal,AbortSignal.timeout(310000)])
    });
    const version=upstream.headers.get("etag");
    return new Response(upstream.status===204?null:upstream.body,{status:upstream.status,headers:{
      "Content-Type":upstream.headers.get("content-type")??"application/json",
      "Cache-Control":"no-store","X-Accel-Buffering":"no",...(version&&{ETag:version}),
    }});
  }catch{
    return Response.json({detail:"Start the Python backend at "+url+"."},{status:503});
  }
}
export {proxy as GET,proxy as POST,proxy as PATCH,proxy as DELETE};
