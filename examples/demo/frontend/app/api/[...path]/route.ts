import type {NextRequest} from "next/server";

const routes=new Set(["GET health","POST agent/orchestrator","POST a2ui/action"]);

function backendUrl(){
  const value=process.env.OMNI_BACKEND_URL?.trim()||"http://127.0.0.1:8000";
  const url=URL.canParse(value)?new URL(value):null;
  if(!url||!/^https?:$/.test(url.protocol)||url.username||url.password||url.search||url.hash)return "";
  return url.href.replace(/\/+$/,"");
}

async function health(url:string,signal:AbortSignal){
  const offline={local:true,online:false,ready:false,model:"",url,problem:""};
  if(!url)return {...offline,problem:"OMNI_BACKEND_URL is not a valid web address."};
  let response:Response;
  try{response=await fetch(url+"/api/health",{redirect:"error",cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(9000)])})}
  catch{return offline}
  const data=response.ok?await response.json().catch(()=>null):null;
  if(data?.status!=="ok")return {...offline,problem:"Another program answered at this address."};
  return {...offline,online:true,ready:data.ready===true,model:typeof data.model==="string"?data.model:""};
}

async function proxy(request:NextRequest,{params}:{params:Promise<{path:string[]}>}){
  const endpoint=(await params).path.join("/");
  const host=request.headers.get("host")??"";
  const origin=request.headers.get("origin");
  const enabled=process.env.OMNI_LOCAL==="1" || process.env.NODE_ENV==="development";
  if(!enabled && endpoint==="health")return Response.json({local:false,online:false});
  if(!enabled || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
    || (origin && origin!=="http://"+host && origin!=="https://"+host)
    || request.headers.get("sec-fetch-site")==="cross-site" || !routes.has(request.method+" "+endpoint)){
    return new Response(null,{status:404});
  }
  const url=backendUrl();
  // Always 200. The page asks every few seconds, and each failure would land in the browser console.
  if(endpoint==="health")return Response.json(await health(url,request.signal),{headers:{"Cache-Control":"no-store"}});
  if(!request.headers.get("content-type")?.startsWith("application/json")){
    return new Response(null,{status:415});
  }
  if(!url)return Response.json({detail:"OMNI_BACKEND_URL is not a valid web address."},{status:503});
  try{
    const upstream=await fetch(url+"/api/"+endpoint,{
      method:"POST",headers:{"Content-Type":"application/json"},redirect:"error",cache:"no-store",
      body:await request.text(),signal:AbortSignal.any([request.signal,AbortSignal.timeout(130000)])
    });
    return new Response(upstream.body,{status:upstream.status,headers:{
      "Content-Type":upstream.headers.get("content-type")??"application/json",
      "Cache-Control":"no-store","X-Accel-Buffering":"no",
    }});
  }catch{
    return Response.json({detail:"Start the Python backend at "+url+"."},{status:503});
  }
}
export {proxy as GET,proxy as POST};
