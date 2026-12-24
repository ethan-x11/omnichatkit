import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {expect,test} from "@playwright/test";
import {fakeModel,freePort,startBackend,startSite} from "./servers";

const python=["Scripts/python.exe","bin/python"].map(file=>resolve("../backend/.venv",file)).find(existsSync);

test("a local copy finds the Python backend by itself and runs its agents",async({page})=>{
  test.skip(!python,"Set up the Python backend first");
  test.setTimeout(90000);
  const model=await fakeModel({key:"local-key"});
  const [port,backendPort]=[await freePort(),await freePort()];
  const backend="http://127.0.0.1:"+backendPort,stops=[model.close];
  try{
    stops.push(await startSite(port,{OMNI_LOCAL:"1",OMNI_BACKEND_URL:backend+"/"}));
    await page.goto(`http://127.0.0.1:${port}/demo`);
    const status=page.locator(".notice"),connect=page.getByRole("button",{name:"Connect model"});
    await expect(status).toContainText("Backend offline");
    await expect(status).toContainText(backend);
    await expect(connect).toBeVisible();

    stops.push(await startBackend(python!,backendPort,{OPENAI_BASE_URL:model.url,OPENAI_MODEL:"test-model",OPENAI_API_KEY:"local-key",EMBEDDING_MODEL:""}));
    await expect(status).toContainText("Backend online",{timeout:15000});
    await expect(status).toContainText("test-model");
    await expect(status).not.toContainText("Backend offline");
    await expect(connect).toHaveCount(0);

    const chat=page.locator(".chat");
    await page.getByRole("button",{name:"Streaming",exact:true}).click();
    await expect(chat).toContainText("Streaming from the test model");
    // The Python validator is stricter about the text around the JSON, so it shows its own template here.
    await page.getByRole("button",{name:"Dashboard",exact:true}).click();
    await expect(chat.locator(".widget")).toHaveCount(4);
    expect(model.seen.every(request=>request.key==="local-key")).toBe(true);

    // Health checks also reach the model server. They have no body.
    const effort=()=>model.seen.findLast(request=>request.body)?.body?.reasoning_effort;
    const thoughts=chat.locator('[data-slot="oc-reasoning"]');
    await expect(thoughts).toHaveCount(0);
    expect(effort()).toBe("none");
    await page.getByRole("button",{name:"Think",exact:true}).click();
    await page.getByRole("button",{name:"Streaming",exact:true}).click();
    await expect(thoughts).toHaveCount(1);
    expect(effort()).toBe("high");

    // The proxy is for this computer's own pages only.
    const health=`http://127.0.0.1:${port}/api/health`;
    expect((await page.request.get(health,{headers:{Origin:"https://example.org"}})).status()).toBe(404);
    expect((await page.request.post(`http://127.0.0.1:${port}/api/providers/connect`,{data:{}})).status()).toBe(404);

    stops.pop()!();
    await status.getByRole("button",{name:"Check again"}).click();
    await expect(status).toContainText("Backend offline");
    await expect(connect).toBeVisible();
  }finally{for(const stop of stops.reverse())stop()}
});

test("explains a backend address that cannot work",async({page})=>{
  const other=await fakeModel();
  const ports=[await freePort(),await freePort()];
  const stops=[other.close];
  try{
    stops.push(...await Promise.all([
      startSite(ports[0],{OMNI_LOCAL:"1",OMNI_BACKEND_URL:"localhost:8000"}),
      startSite(ports[1],{OMNI_LOCAL:"1",OMNI_BACKEND_URL:other.origin}),
    ]));
    await page.goto(`http://127.0.0.1:${ports[0]}/demo`);
    await expect(page.locator(".notice")).toContainText("OMNI_BACKEND_URL is not a valid web address.");
    await page.goto(`http://127.0.0.1:${ports[1]}/demo`);
    await expect(page.locator(".notice")).toContainText("Another program answered at this address.");
  }finally{for(const stop of stops.reverse())stop()}
});
