import {existsSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {expect,test} from "@playwright/test";
import {fakeModel,fakeWeather,forTitle,freePort,startBackend,startSite} from "./servers";

const python=["Scripts/python.exe","bin/python"].map(file=>resolve("../backend/.venv",file)).find(existsSync);

test("a local copy finds the Python backend by itself, runs its agents and saves chats",async({page})=>{
  test.skip(!python,"Set up the Python backend first");
  test.setTimeout(120000);
  const model=await fakeModel({key:"local-key"}),weather=await fakeWeather();
  const [port,backendPort]=[await freePort(),await freePort()];
  const folder=mkdtempSync(join(tmpdir(),"omni-chats-"));
  const backend="http://127.0.0.1:"+backendPort,stops=[()=>rmSync(folder,{recursive:true,force:true,maxRetries:5}),model.close,weather.close];
  const start=()=>startBackend(python!,backendPort,{INFERENCE_PROVIDER:"Test Lab",INFERENCE_BASE_URL:model.url,INFERENCE_MODEL:"test-model",
    INFERENCE_API_KEY:"local-key",EMBEDDING_MODEL:"",CHAT_DB:join(folder,"chats.sqlite3"),...weather.env});
  try{
    stops.push(await startSite(port,{OMNI_LOCAL:"1",OMNI_BACKEND_URL:backend+"/"}));
    await page.goto(`http://127.0.0.1:${port}/demo`);
    const status=page.locator(".notice"),connect=page.getByRole("button",{name:"Connect model"});
    await expect(status).toContainText("Backend offline");
    await expect(status).toContainText(backend);
    await expect(connect).toBeVisible();

    // This chat starts without the backend. It has to go on when the backend arrives.
    const chat=page.locator(".chat");
    await page.getByRole("button",{name:"Streaming",exact:true}).click();
    await expect(chat).toContainText("This response is streaming through its AG-UI adapter");
    stops.push(await start());
    await expect(status).toContainText("Backend online",{timeout:15000});
    await expect(status).toContainText("test-model · Test Lab");
    await expect(status).not.toContainText("Backend offline");
    await expect(connect).toHaveCount(0);

    await page.getByRole("button",{name:"Streaming",exact:true}).click();
    await expect(chat).toContainText("Streaming from the test model");
    await expect(chat).toContainText("This response is streaming through its AG-UI adapter");
    await expect(chat.getByRole("alert")).toHaveCount(0);
    await page.getByRole("button",{name:"Start over"}).click();
    await expect(chat).toContainText("What would you like to try?");

    await page.getByRole("button",{name:"Dashboard",exact:true}).click();
    await expect(chat).toContainText("Card from the test model");
    await expect(chat).toContainText("The agents are done.");
    // Buttons in a generated interface reach the agent that made it, and it changes the interface.
    await chat.getByLabel("Your name").fill("Ada");
    await chat.getByRole("button",{name:"Greet"}).click();
    await expect(chat).toContainText("Hello Ada");
    // Text typed right before a switch moves along, even when saving it takes a while.
    const change=async(version:string)=>{
      await page.getByRole("radio",{name:version,exact:true}).check();
      await expect(page.locator(".parts")).toHaveCount(version==="OmniChat"?0:1);
    };
    await page.route("**/surfaces",async route=>{await new Promise(resolve=>setTimeout(resolve,400));await route.continue()});
    for(const [version,name] of [["Separate parts","Grace"],["OmniChat","Alan"]]){
      await chat.getByLabel("Your name").fill(name);
      await change(version);
      await expect(chat.getByLabel("Your name")).toHaveValue(name);
      await expect(chat.getByText("Hello Ada")).toHaveCount(1);
    }
    await page.unroute("**/surfaces");
    await page.getByRole("button",{name:"Weather",exact:true}).click();
    await expect(chat.getByText("The agents are done.")).toHaveCount(2);
    // The steps fold once the reply is complete, and a result opens with a click.
    const steps=chat.getByRole("button",{name:/^Activity .*2 tool calls/}).last();
    await expect(steps).toHaveAttribute("aria-expanded","false");
    await steps.click();
    await expect(chat.getByRole("button",{name:/^Choose agents/}).last()).toBeVisible();
    await expect(chat.getByText("Partly cloudy")).toBeHidden();
    await chat.getByRole("button",{name:/^Weather in Austin/}).click();
    await expect(chat.getByText("Partly cloudy")).toBeVisible();
    // The agents report to the manager. The page shows their tools and its answer.
    await expect(chat).not.toContainText("Weather report");
    const report=model.seen.findLast(request=>request.body?.messages?.at(-1)?.role==="tool")?.body?.messages?.at(-1)?.content;
    expect(report).toContain("weather-agent: Weather report");
    expect(JSON.stringify(model.seen)).toContain("70.7");
    await page.getByRole("button",{name:"Approval",exact:true}).click();
    await page.getByRole("button",{name:"Approve",exact:true}).click();
    await expect(chat).toContainText("Two seats are reserved in this simulation.");
    expect(model.seen.every(request=>request.key==="local-key")).toBe(true);

    // Health checks also reach the model server. They have no body.
    const effort=()=>model.seen.findLast(request=>request.body&&!forTitle(request))?.body?.reasoning_effort;
    const thoughts=chat.locator('[data-slot="oc-reasoning"]');
    await expect(thoughts).toHaveCount(0);
    expect(effort()).toBe("none");
    // The page saves a reply once it is complete.
    const kept=page.waitForResponse(response=>response.url().endsWith("/messages")&&!!response.request().postData()?.includes("Streaming from the test model"));
    await page.getByRole("button",{name:"Think",exact:true}).click();
    await page.getByRole("button",{name:"Streaming",exact:true}).click();
    await expect(thoughts).toHaveCount(1);
    expect(effort()).toBe("high");
    expect((await kept).ok()).toBe(true);

    // The chat outlives the page and the backend, with its interface and tool cards.
    stops.pop()!();
    stops.push(await start());
    for(const [version,typed,greeted,next] of [["OmniChat","Alan","Ada","Marie"],["Separate parts","Marie","Marie","Rosa"]]){
      await page.reload();
      await expect(status).toContainText("Backend online",{timeout:15000});
      await change(version);
      await expect(chat).not.toContainText("Card from the test model");
      const saved=page.getByRole("group",{name:"Session list"}).getByRole("button",{name:"Named by the test model",exact:true});
      await saved.click();
      await expect(chat.getByText("Card from the test model")).toHaveCount(1);
      await expect(chat.getByLabel("Your name")).toHaveValue(typed);
      await expect(chat.getByText("Hello "+greeted,{exact:true})).toHaveCount(1);
      await expect(chat).toContainText("Two seats are reserved in this simulation.");
      await expect(chat.getByRole("button",{name:/^Reserve 2 seats/})).toHaveCount(1);
      await steps.click();
      await chat.getByRole("button",{name:/^Weather in Austin/}).click();
      await expect(chat.getByText("Partly cloudy")).toBeVisible();
      await expect(thoughts).toHaveCount(1);
      // Its button still reaches the agent.
      await chat.getByLabel("Your name").fill(next);
      await chat.getByRole("button",{name:"Greet"}).click();
      await expect(chat.getByText("Hello "+next,{exact:true})).toHaveCount(1);
    }
    await change("OmniChat");
    await page.getByRole("button",{name:"Streaming",exact:true}).click();
    await expect(chat.getByText("Streaming from the test model")).toHaveCount(2);
    await expect(chat.getByRole("alert")).toHaveCount(0);

    // The proxy is for this computer's own pages only.
    const sessions=`http://127.0.0.1:${port}/api/sessions`;
    expect((await page.request.get(sessions+"?limit=5")).status()).toBe(200);
    expect((await page.request.get(sessions+"?limit=5",{headers:{Origin:"https://example.org"}})).status()).toBe(404);
    expect((await page.request.delete(sessions)).status()).toBe(404);
    expect((await page.request.post(sessions,{data:"text",headers:{"Content-Type":"text/plain"}})).status()).toBe(415);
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
