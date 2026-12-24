import type {NextRequest} from "next/server";

const routes=new Set(["GET health","GET models","POST providers/test","POST providers/connect","DELETE providers/connect","POST agent/orchestrator","POST a2ui/action"]);

async function proxy(request:NextRequest,{params}:{params:Promise<{path:string[]}>}){
  const endpoint=(await params).path.join("/");
  const host=request.headers.get("host")??"";
  const origin=request.headers.get("origin");
  const enabled=process.env.OMNI_LOCAL==="1" || process.env.NODE_ENV==="development";
  if(!enabled && endpoint==="health")return Response.json({local:false,ready:false});
  if(!enabled || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
    || (origin && origin!=="http://"+host && origin!=="https://"+host)
    || request.headers.get("sec-fetch-site")==="cross-site" || !routes.has(request.method+" "+endpoint)){
    return new Response(null,{status:404});
  }
  if(request.method==="POST" && !request.headers.get("content-type")?.startsWith("application/json")){
    return new Response(null,{status:415});
  }
  const headers={"Content-Type":"application/json","X-Connection":request.headers.get("x-connection")??""};
  try{
    const upstream=await fetch("http://127.0.0.1:8000/api/"+endpoint,{
      method:request.method,headers,redirect:"error",cache:"no-store",
      body:request.method==="POST"?await request.text():undefined,
      signal:AbortSignal.any([request.signal,AbortSignal.timeout(endpoint==="health"?9000:130000)])
    });
    return new Response(upstream.body,{status:upstream.status,headers:{
      "Content-Type":upstream.headers.get("content-type")??"application/json",
      "Cache-Control":"no-store","X-Accel-Buffering":"no",
    }});
  }catch{
    return Response.json({detail:"Start the Python backend on port 8000."},{status:503});
  }
}
export {proxy as GET,proxy as POST,proxy as DELETE};
