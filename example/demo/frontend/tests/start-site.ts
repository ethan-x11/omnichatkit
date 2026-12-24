import {spawn} from "node:child_process";

// Own the Node process directly. A Windows command shell can orphan the Next server.
export default async function setup(){
  const child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","3143"],{
    env:{...process.env,OMNI_LOCAL:"0",NEXT_TELEMETRY_DISABLED:"1"},
    stdio:["ignore","pipe","inherit"],windowsHide:true,
  });
  const stop=()=>{if(child.exitCode===null)child.kill()};
  try{
    await new Promise<void>((resolve,reject)=>{
      const deadline=setTimeout(()=>reject(Error("Preview startup timed out")),30000);
      child.once("error",reject);
      child.once("exit",code=>{clearTimeout(deadline);reject(Error("Preview exited with "+code))});
      child.stdout.on("data",data=>{
        if(data.toString().includes("Ready in")){
          clearTimeout(deadline);
          resolve();
        }
      });
    });
    return stop;
  }catch(error){stop();throw error}
}
