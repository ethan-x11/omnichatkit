import {expect,test,type Page} from "@playwright/test";
import dashboard from "../generated/dashboard.json";
import {InferenceError,baseUrl,chat,connect,discover,explain,readEvents,withThinking,type Piece,type Provider,type Reason} from "../lib/inference";
import {gallery,intent} from "../lib/simulation";
import {checkSurface,readSurface} from "../lib/surface-check";
import {fakeModel,forTitle} from "./servers";

const custom=(url:string,rest:Partial<Provider>={}):Provider=>({server:"custom",url,key:"",model:"test-model",...rest});
const reason=async(work:Promise<unknown>)=>work.then(()=>"none",error=>error instanceof InferenceError?error.reason:String(error));
const collect=async(work:AsyncIterable<Piece>,kind:Piece["type"]="text")=>{let all="";for await(const {type,text} of work)if(type===kind)all+=text;return all};

test.describe("direct client",()=>{
  test("accepts only safe addresses",()=>{
    expect(baseUrl(" https://api.example.com/v1/ ")).toBe("https://api.example.com/v1");
    expect(baseUrl("http://127.0.0.1:1234/v1")).toBe("http://127.0.0.1:1234/v1");
    expect(baseUrl("http://localhost:1234/v1")).toBe("http://localhost:1234/v1");
    expect(baseUrl("http://[::1]:1234/v1")).toBe("http://[::1]:1234/v1");
    for(const bad of ["","127.0.0.1:1234","http://example.com/v1","http://localhost.example.com/v1","file:///etc/hosts","javascript:alert(1)",
      "https://user:pass@example.com/v1","https://example.com/v1?key=1","https://example.com/v1#x","https:\\\\example.com"])expect(baseUrl(bad),bad).toBe("");
  });

  test("reads events split anywhere, even inside a character",async()=>{
    const bytes=new TextEncoder().encode('data: {"a":"é✓"}\r\n\r\n: comment\nevent: x\ndata:two\n\ndata: last');
    for(const size of [1,2,3,7,1000]){
      const parts:Uint8Array[]=[];
      for(let i=0;i<bytes.length;i+=size)parts.push(bytes.slice(i,i+size));
      const events:string[]=[];
      for await(const event of readEvents(new ReadableStream({start(c){parts.forEach(part=>c.enqueue(part));c.close()}})))events.push(event);
      expect(events,"chunks of "+size).toEqual(['{"a":"é✓"}',"two","last"]);
    }
  });

  test("lists chat models, connects and streams",async()=>{
    const model=await fakeModel({key:"right"});
    try{
      const provider=custom(model.url,{key:"right"});
      expect(await discover(provider)).toEqual(["test-model"]);
      await connect(provider);
      expect(model.seen.at(-1)?.body?.max_tokens).toBe(2);
      await connect({...provider,model:"new-style"});
      expect(await collect(chat(provider,[{role:"user",content:"Hi"}],{limit:5000}))).toBe("Streaming from the test model");
    }finally{model.close()}
  });

  test("names each problem",async()=>{
    const model=await fakeModel({key:"right"}),open=await fakeModel();
    const ask=(content:string)=>collect(chat(custom(open.url),[{role:"user",content}],{limit:5000}));
    try{
      expect(await reason(discover(custom(model.url)))).toBe("missing-key");
      expect(await reason(connect(custom(model.url,{key:"wrong"})))).toBe("key");
      expect(await reason(connect(custom(model.url,{key:"pasted\nkey"})))).toBe("key");
      expect(await reason(connect(custom(open.url,{model:"gone"})))).toBe("model");
      // LM Studio answers an unknown path with 200 and an error.
      expect(await reason(connect(custom(open.origin)))).toBe("address");
      expect(await reason(discover(custom(open.origin)))).toBe("no-list");
      expect(await reason(ask("end early"))).toBe("interrupted");
      expect(await reason(ask("stop halfway"))).toBe("interrupted");
    }finally{model.close();open.close()}
    expect(await reason(discover(custom(open.url)))).toBe("unreachable");
  });

  test("stops waiting for a silent server, and leaves a cancelled request alone",async()=>{
    const {createServer}=await import("node:http");
    const server=createServer(()=>undefined);
    await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
    const address=server.address() as {port:number};
    const silent=custom(`http://127.0.0.1:${address.port}/v1`);
    try{
      expect(await reason(collect(chat(silent,[],{limit:200})))).toBe("timeout");
      expect(await reason(collect(chat(silent,[],{signal:AbortSignal.abort(),limit:200})))).toContain("AbortError");
    }finally{server.closeAllConnections();server.close()}
  });

  test("asks each model to think in the way it understands",()=>{
    const system={role:"system" as const,content:"Be brief."},user={role:"user" as const,content:"Hi"},messages=[system,user];
    const at=(model:string,rest:Partial<Provider>={})=>custom("http://127.0.0.1:1234/v1",{model,...rest});
    expect(withThinking(at("qwen"),messages)).toEqual({messages});
    for(const model of ["qwen","gemma-3-12b","gemma-40b"])expect(withThinking(at(model),messages,true),model).toEqual({messages,reasoning_effort:"high"});
    for(const model of ["qwen","google/gemma-4-e4b"])expect(withThinking(at(model),messages,false),model).toEqual({messages,reasoning_effort:"none"});
    for(const elsewhere of [{server:"ollama" as const},{url:"https://api.example.com/v1"}])expect(withThinking(at("gemma-4",elsewhere),messages,true)).toEqual({messages,reasoning_effort:"high"});
    for(const model of ["gemma-4-12b","google/gemma-4-e4b","gemma4:12b","Gemma4"]){
      expect(withThinking(at(model),messages,true),model).toEqual({messages:[{role:"system",content:"<|think|>\nBe brief."},user]});
    }
    expect(withThinking(at("gemma4"),[user],true).messages.map(({role})=>role)).toEqual(["system","user"]);
    expect(system.content,"the caller's messages stay as they were").toBe("Be brief.");
  });

  test("keeps thoughts apart from the answer, and copes with servers that have no such setting",async()=>{
    const server=await fakeModel({models:["test-model","gemma-4-test","fixed"]});
    const ask=(provider:Provider,kind:Piece["type"],thinking=true)=>collect(chat(provider,[{role:"user",content:"Hi"}],{thinking,limit:5000}),kind);
    try{
      for(const model of ["test-model","gemma-4-test"]){
        const provider=custom(server.url,{model});
        expect(await ask(provider,"thought"),model).toBe("Weighing the options.");
        expect(await ask(provider,"text"),model).toBe("Streaming from the test model");
        expect(await ask(provider,"thought",false),model).toBe("");
      }
      const fixed=custom(server.url,{model:"fixed"}),before=server.seen.length;
      expect(await ask(fixed,"text")).toBe("Streaming from the test model");
      expect(await ask(fixed,"text",false)).toBe("Streaming from the test model");
      // Refused once, asked again without it, and not tried a second time.
      expect(server.seen.slice(before).map(({body})=>body?.reasoning_effort)).toEqual(["high",undefined,undefined]);
      const failed=server.seen.length;
      expect(await reason(ask(custom(server.url,{model:"gone"}),"text"))).toBe("model");
      expect(server.seen.length,"other problems are not retried").toBe(failed+1);
    }finally{server.close()}
  });

  test("explains every problem without repeating the key",()=>{
    const reasons:Reason[]=["address","empty","failed","interrupted","key","limit","missing-key","model","no-list","timeout","unreachable"];
    const here={hostname:"127.0.0.1",origin:"http://127.0.0.1:3000"},hosted={hostname:"demo.example",origin:"https://demo.example"};
    for(const server of ["ollama","lmstudio","custom"] as const)for(const why of reasons)for(const page of [here,hosted]){
      const text=explain(new InferenceError(why),{server,url:"https://api.example.com/v1",key:"sk-secret",model:"test-model"},page);
      expect(text.length,server+" "+why).toBeGreaterThan(20);
      expect(text).not.toContain("sk-secret");
    }
    const ollama:Provider={server:"ollama",url:"http://127.0.0.1:11434/v1",key:"",model:"x"},down=new InferenceError("unreachable");
    expect(explain(down,ollama,here)).toBe("Can’t reach Ollama at 127.0.0.1:11434. Check that it is running.");
    expect(explain(down,ollama,hosted)).toContain("add https://demo.example to OLLAMA_ORIGINS");
    // LM Studio also has an API under /api/v1, but it is not this one.
    const studio:Provider={server:"lmstudio",url:"http://127.0.0.1:1234/api/v1",key:"sk-or-v1-secret",model:"x"},rejected=new InferenceError("key");
    expect(explain(new InferenceError("address"),studio,here)).toContain("LM Studio normally uses http://127.0.0.1:1234/v1.");
    expect(explain(rejected,studio,here)).toContain("This key isn’t from LM Studio");
    expect(explain(rejected,studio,here)).not.toContain("secret");
    expect(explain(rejected,{...studio,key:"sk-lm-old"},here)).toContain("LM Studio rejected the API key.");
  });
});

test.describe("generated interfaces",()=>{
  const surface=(components:unknown[],more:unknown[]=[])=>[{version:"1.0",createSurface:{surfaceId:"mine",components}},...more];
  const text={id:"root",component:"Text",text:"Hi"};

  test("accepts every official example and the dashboard",()=>{
    for(const example of gallery){
      const frames=checkSurface(example.messages,"ours");
      expect(frames,example.slug).not.toBeNull();
      expect(JSON.stringify(frames)).toContain('"surfaceId":"ours"');
    }
    expect(checkSurface(dashboard,"ours")).not.toBeNull();
  });

  test("rejects anything it cannot draw",()=>{
    const chart={id:"root",component:"PieChart","@catalogId":"https://omnichatkit.dev/catalogs/analytics/v1",title:"Sales",data:[{label:"a",value:1}]};
    expect(checkSurface(surface([chart]),"ours")).not.toBeNull();
    const bad:Record<string,unknown>={
      "not a list":{},"nothing":[],"no root":surface([{...text,id:"other"}]),"unknown component":surface([{id:"root",component:"Marquee"}]),
      "missing text":surface([{id:"root",component:"Text"}]),"missing child":surface([{id:"root",component:"Column",children:["gone"]}]),
      "circular":surface([{id:"root",component:"Column",children:["root"]}]),"second surface":[...surface([text]),...surface([text])],
      "update first":[{version:"1.0",updateComponents:{surfaceId:"mine",components:[text]}}],
      "unknown catalog":surface([{...text,"@catalogId":"https://example.com/other"}]),"old version":[{version:"0.9",createSurface:{surfaceId:"mine",components:[text]}}],
      "bad chart":surface([{...chart,data:[{label:"a",value:"1"}]}]),"unknown chart":surface([{...chart,component:"constructor"}]),
      "too many messages":surface([text],Array(32).fill({version:"1.0",updateDataModel:{surfaceId:"mine",path:"/a",value:1}})),
    };
    for(const [name,messages] of Object.entries(bad))expect(checkSurface(messages,"ours"),name).toBeNull();
  });

  test("finds the JSON in a chatty reply",()=>{
    const json=JSON.stringify(surface([text]));
    for(const reply of [json,"```json\n"+json+"\n```","<think>[maybe]</think>Here you go:\n"+json+"\nEnjoy!",JSON.stringify({messages:surface([text])}),JSON.stringify(surface([text])[0])]){
      expect(readSurface(reply,"ours"),reply.slice(0,40)).toHaveLength(1);
    }
    for(const reply of ["","Sorry, I can’t.","[1,2","```json\n{}\n```"])expect(readSurface(reply,"ours")).toBeNull();
  });

  test("sends only real interface requests to the generator",()=>{
    const kind=(content:string,role="user")=>intent([{role,content}]).kind;
    expect(kind("Create a registration form")).toBe("form");
    expect(kind("Build a support dashboard")).toBe("dashboard");
    expect(kind("Show me a contact card")).toBe("interface");
    expect(kind("Reserve two seats")).toBe("booking");
    expect(kind('{"status":"reserved"}',"tool")).toBe("result");
    for(const question of ["What information do you store?","List Python’s reserved words","How does performance compare?","Is this stable?"])expect(kind(question),question).toBe("chat");
  });
});

test.describe("playground",()=>{
  // Never reach for a model server that is really running on this computer.
  async function serve(page:Page,port:number,model:{origin:string}|null){
    await page.context().route(`http://127.0.0.1:${port}/**`,route=>model
      ?route.continue({url:route.request().url().replace(/^http:\/\/[^/]+/,model.origin)}):route.abort("connectionrefused"));
  }
  const dialog=(page:Page)=>page.getByRole("dialog");
  const status=(page:Page)=>page.locator(".notice");
  async function send(page:Page,text:string){
    const message=page.getByLabel("Message",{exact:true});
    await message.fill(text);
    await message.press("Enter");
  }

  test("connects straight to LM Studio, chats, and builds interfaces",async({page})=>{
    const model=await fakeModel({key:"sk-lm-right"});
    const toSite:string[]=[];
    page.on("request",request=>{if(request.url().startsWith("http://127.0.0.1:3143"))toSite.push(request.url()+(request.postData()??"")+JSON.stringify(request.headers()))});
    try{
      await serve(page,1234,model);
      await page.goto("/demo");
      await expect(status(page)).toContainText("Mock mode");
      await page.getByRole("button",{name:"Connect model"}).click();
      await dialog(page).getByRole("radio",{name:/LM Studio/}).check();
      await expect(dialog(page).getByLabel("Base URL")).toHaveValue("http://127.0.0.1:1234/v1");
      await expect(dialog(page)).toContainText("LM Studio needs an API token.");
      const key=dialog(page).getByLabel(/API token/);
      await key.fill("sk-lm-wrong");
      await key.press("Enter");
      await expect(dialog(page)).toContainText("LM Studio rejected the API key.");
      await expect(dialog(page)).not.toContainText("sk-lm-wrong");
      await key.fill("sk-lm-right");
      await dialog(page).getByRole("button",{name:"Find models"}).click();
      await expect(dialog(page).getByLabel("Model")).toHaveValue("test-model");
      await dialog(page).getByRole("button",{name:"Connect"}).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(status(page)).toContainText("test-model · LM Studio");

      const chatPane=page.locator(".chat");
      await page.getByRole("button",{name:"Streaming",exact:true}).click();
      await expect(chatPane).toContainText("Streaming from the test model");
      await send(page,"Show me a contact card");
      await expect(chatPane).toContainText("Card from the test model");
      await send(page,"Show me a broken card");
      await expect(chatPane).toContainText("Template fallback");
      const chats=()=>model.seen.filter(request=>!forTitle(request)).length,asked=chats();
      await page.getByRole("button",{name:"Weather",exact:true}).click();
      await expect(chatPane).toContainText("Austin, TX");
      expect(chats(),"weather stays simulated").toBe(asked);

      await page.getByRole("button",{name:"Model settings"}).click();
      await dialog(page).getByRole("button",{name:"Disconnect"}).click();
      await expect(status(page)).toContainText("Mock mode");
      expect(toSite.length).toBeGreaterThan(0);
      expect(toSite.join()).not.toContain("sk-lm-");
      expect(await page.evaluate(()=>JSON.stringify([{...localStorage},{...sessionStorage}]))).not.toContain("sk-lm-");
    }finally{model.close()}
  });

  test("thinks only when asked to, in mock mode",async({page})=>{
    await page.goto("/demo");
    const think=page.getByRole("button",{name:"Think",exact:true}),thoughts=page.locator('.chat [data-slot="oc-reasoning"]');
    const pane=page.locator(".chat"),reply="This response is streaming through its AG-UI adapter";
    await expect(think).toHaveAttribute("aria-pressed","false");
    await send(page,"Hello");
    await expect(pane).toContainText(reply);
    await expect(thoughts).toHaveCount(0);
    await think.click();
    await expect(think).toHaveAttribute("aria-pressed","true");
    await expect(pane,"the conversation stays").toContainText(reply);
    await page.getByRole("button",{name:"Weather",exact:true}).click();
    await expect(pane).toContainText("Austin, TX");
    await expect(thoughts).toHaveCount(1);
    await expect(pane).not.toContainText("think>");
  });

  test("switches the connected model's thinking on and off",async({page})=>{
    const model=await fakeModel();
    const asked=()=>model.seen.filter(request=>request.body?.stream&&!forTitle(request)).map(({body})=>body!);
    try{
      await page.goto("/demo");
      await page.getByRole("button",{name:"Connect model"}).click();
      await dialog(page).getByRole("radio",{name:/Custom/}).check();
      await dialog(page).getByLabel("Base URL").fill(model.url);
      await dialog(page).getByLabel("Model",{exact:true}).fill("test-model");
      await dialog(page).getByRole("button",{name:"Connect"}).click();
      await expect(dialog(page)).toHaveCount(0);

      const think=page.getByRole("button",{name:"Think",exact:true}),pane=page.locator(".chat"),thoughts=pane.locator('[data-slot="oc-reasoning"]');
      await think.click();
      await send(page,"Hello");
      await expect(pane).toContainText("Streaming from the test model");
      await expect(thoughts).toHaveCount(1);
      await thoughts.getByRole("button").first().click();
      await expect(thoughts).toContainText("Weighing the options.");
      await expect(pane).not.toContainText("think>");

      await send(page,"Show me a contact card");
      await expect(pane).toContainText("Card from the test model");
      await expect(thoughts).toHaveCount(2);

      await think.click();
      await send(page,"Hello again");
      await expect(pane.getByText("Streaming from the test model")).toHaveCount(2);
      await expect(thoughts).toHaveCount(2);
      expect(asked().map(({reasoning_effort})=>reasoning_effort)).toEqual(["high","high","none"]);
      expect(JSON.stringify(asked()),"thoughts are not sent back").not.toContain("Weighing");
    }finally{model.close()}
  });

  test("keeps the connection when a reply is cut off",async({page})=>{
    const model=await fakeModel();
    try{
      await page.goto("/demo");
      await page.getByRole("button",{name:"Connect model"}).click();
      await dialog(page).getByRole("radio",{name:/Custom/}).check();
      await dialog(page).getByLabel("Base URL").fill("http://example.com/v1");
      await dialog(page).getByRole("button",{name:"Find models"}).click();
      await expect(dialog(page)).toContainText("starts with https://");
      await dialog(page).getByLabel("Base URL").fill(model.url);
      await dialog(page).getByLabel("Model",{exact:true}).fill("test-model");
      await dialog(page).getByRole("button",{name:"Connect"}).click();
      await expect(dialog(page)).toHaveCount(0);
      await send(page,"stop halfway");
      await expect(status(page)).toContainText("stopped before the reply was finished");
      await expect(page.locator(".companion")).toHaveAttribute("data-mood","dizzy");
      await send(page,"Hello again");
      await expect(page.locator(".chat")).toContainText("Streaming from the test model");
      await expect(status(page)).toContainText("Live");
      await expect(status(page)).not.toContainText("stopped");
    }finally{model.close()}
  });

  test("says how to fix a server it cannot reach",async({page})=>{
    await serve(page,11434,null);
    await page.goto("/demo");
    await page.getByRole("button",{name:"Connect model"}).click();
    await dialog(page).getByRole("radio",{name:/Ollama/}).check();
    await expect(dialog(page)).toContainText("Can’t reach Ollama at 127.0.0.1:11434. Check that it is running.");
    await expect(dialog(page).getByLabel("Model")).toBeEditable();
    await expect(dialog(page).getByLabel(/API (key|token)/)).toHaveCount(0);
  });

  test("uses another address for Ollama, and the default again once it is cleared",async({page})=>{
    const model=await fakeModel();
    try{
      await serve(page,11434,null);
      await page.goto("/demo");
      await page.getByRole("button",{name:"Connect model"}).click();
      await dialog(page).getByRole("radio",{name:/Ollama/}).check();
      const address=dialog(page).getByLabel("Base URL"),find=dialog(page).getByRole("button",{name:"Find models"});
      await expect(address).toHaveValue("http://127.0.0.1:11434/v1");
      await address.fill("");
      await find.click();
      await expect(dialog(page)).toContainText("Can’t reach Ollama at 127.0.0.1:11434.");
      await address.fill(model.url);
      await expect(dialog(page)).not.toContainText("Can’t reach");
      await find.click();
      await expect(dialog(page).getByLabel("Model")).toHaveValue("test-model");
      await dialog(page).getByRole("button",{name:"Connect"}).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(status(page)).toContainText("test-model · Ollama");
      await send(page,"Hello");
      await expect(page.locator(".chat")).toContainText("Streaming from the test model");
      await page.getByRole("button",{name:"Model settings"}).click();
      await expect(address).toHaveValue(model.url);
    }finally{model.close()}
  });

  test("follows the site's theme and accent",async({page})=>{
    const look=(selector:string)=>page.locator(selector).evaluate(element=>{
      const style=getComputedStyle(element);
      return [...["--panel","--ink","--muted","--line","--a"].map(name=>style.getPropertyValue(name)),style.colorScheme];
    });
    await page.goto("/demo");
    const seen:string[]=[];
    for(const theme of ["dark","light"]){
      if(theme==="light")await page.locator(".actions [aria-pressed]").click();
      await expect(page.locator(".site")).toHaveAttribute("data-theme",theme);
      await page.getByRole("button",{name:"Connect model"}).click();
      expect(await look(".connect"),theme).toEqual(await look(".site"));
      seen.push(await dialog(page).evaluate(element=>getComputedStyle(element).backgroundColor));
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
    }
    expect(seen[0]).not.toBe(seen[1]);
  });

  test("draws one focus ring around the message box, and keeps the ring on other controls",async({page})=>{
    const ring=(target:ReturnType<Page["locator"]>)=>target.evaluate(element=>getComputedStyle(element).outlineStyle);
    await page.goto("/demo");
    const message=page.getByLabel("Message",{exact:true});
    await message.focus();
    await expect.poll(()=>ring(page.locator('.chat [data-slot="oc-composer"]'))).toBe("solid");
    expect(await ring(message),"no second box inside").toBe("none");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button",{name:"Think",exact:true})).toBeFocused();
    expect(await ring(page.locator(":focus"))).toBe("solid");
    await page.getByRole("button",{name:"Connect model"}).focus();
    expect(await ring(page.locator(":focus"))).toBe("solid");
  });

  test("hands over to the backend as soon as it starts, and forgets the direct key",async({page})=>{
    const model=await fakeModel({key:"right"});
    const health={local:true,online:false,ready:false,model:"",url:"http://127.0.0.1:8000",problem:""};
    await page.route("**/api/health",route=>route.fulfill({json:health}));
    try{
      await page.goto("/demo");
      await expect(status(page)).toContainText("Backend offline");
      await page.getByRole("button",{name:"Connect model"}).click();
      await dialog(page).getByRole("radio",{name:/Custom/}).check();
      await dialog(page).getByLabel("Base URL").fill(model.url);
      await dialog(page).getByLabel(/API key/).fill("right");
      await dialog(page).getByLabel("Model",{exact:true}).fill("test-model");
      await dialog(page).getByRole("button",{name:"Connect"}).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(status(page)).toContainText("Live");
      await expect(status(page)).toContainText("Backend offline");

      // Nothing on the page is touched. It has to notice by itself.
      Object.assign(health,{online:true,ready:true,model:"agent-model"});
      await expect(status(page)).toContainText("Backend online",{timeout:8000});
      await expect(status(page)).toContainText("agent-model");
      await expect(page.getByRole("button",{name:/Connect model|Model settings/})).toHaveCount(0);

      Object.assign(health,{online:true,ready:false,model:""});
      await page.getByRole("button",{name:"Check again"}).click();
      await expect(status(page)).toContainText("Add INFERENCE_MODEL to backend/.env");
      await page.getByRole("button",{name:"Streaming",exact:true}).click();
      await expect(page.locator(".chat")).toContainText("This response is streaming through its AG-UI adapter");

      Object.assign(health,{online:false});
      await page.getByRole("button",{name:"Check again"}).click();
      await expect(status(page)).toContainText("Backend offline");
      await expect(status(page)).not.toContainText("Live");
      await expect(page.getByRole("button",{name:"Connect model"})).toBeVisible();
    }finally{model.close()}
  });

  test("asks a hosted site about the backend only once",async({page})=>{
    let asked=0;
    page.on("request",request=>{if(request.url().endsWith("/api/health"))asked++});
    await page.goto("/demo");
    await expect(status(page)).toContainText("Mock mode");
    await page.waitForTimeout(5500);
    expect(asked).toBe(1);
  });
});
