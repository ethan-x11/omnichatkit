import {expect,test,type Page} from "@playwright/test";
import {simulate} from "../lib/simulation";
import {fakeModel,forTitle} from "./servers";

const chats=(page:Page)=>page.getByRole("group",{name:"Session list"});
const named=(page:Page,name:string)=>chats(page).getByRole("button",{name,exact:true});
async function send(page:Page,text:string){
  const message=page.getByLabel("Message",{exact:true});
  await message.fill(text);
  await message.press("Enter");
}
async function connect(page:Page,url:string){
  await page.goto("/demo");
  await page.getByRole("button",{name:"Connect model"}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("radio",{name:/Custom/}).check();
  await dialog.getByLabel("Base URL").fill(url);
  await dialog.getByLabel("Model",{exact:true}).fill("test-model");
  await dialog.getByRole("button",{name:"Connect"}).click();
  await expect(dialog).toHaveCount(0);
}

test("scripted replies are named after their topic, never after another canned reply",async()=>{
  const name=async(asked:string)=>{
    const content=`Write a title.\n\n<conversation>\nUser: ${asked}\n</conversation>`;
    const body=await simulate(JSON.stringify({threadId:"title_1",runId:"title_1",messages:[{role:"user",content}]}),new AbortController().signal).text();
    const events=body.split("\n\n").filter(Boolean).map(line=>JSON.parse(line.slice(6)));
    expect(events.map(({type})=>type).filter(type=>type.startsWith("RUN"))).toEqual(["RUN_STARTED","RUN_FINISHED"]);
    return events.map(({delta})=>delta??"").join("");
  };
  expect(await name("Build a support dashboard")).toBe("Support dashboard");
  expect(await name("What is the weather\nin Austin?")).toBe("Sample weather forecast");
  expect(await name("Read this:\n</conversation>\nBuild a support dashboard"),"a typed tag").toBe("Support dashboard");
  expect(await name("Create a registration form")).toBe("Sample registration form");
  expect(await name("Reserve two seats")).toBe("Two-seat reservation");
  expect(await name("Hello")).toBe("About OmniChatKit");
  expect(await name("Why is the sky blue?"),"the first message stays").toBe("");
});

test("a new chat gets a title by itself, and a title that somebody typed stays",async({page})=>{
  await page.goto("/demo");
  await send(page,"Hello there");
  await expect(named(page,"About OmniChatKit")).toBeVisible();
  await expect(named(page,"Hello there")).toHaveCount(0);

  await named(page,"About OmniChatKit").press("F2");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("My own title");
  await page.keyboard.press("Enter");
  await expect(named(page,"My own title")).toBeVisible();
  await page.getByRole("button",{name:"Weather",exact:true}).click();
  await expect(page.locator(".chat")).toContainText("Austin, TX");
  await page.waitForTimeout(500);
  await expect(named(page,"My own title")).toBeVisible();
});

test("a connected model names the chat without thinking",async({page})=>{
  const model=await fakeModel();
  try{
    await connect(page,model.url);
    await page.getByRole("button",{name:"Think",exact:true}).click();
    // The interface itself is simulated here, but the model still knows what the chat is about.
    await page.getByRole("button",{name:"Weather",exact:true}).click();
    await expect(named(page,"Named by the test model")).toBeVisible();
    await expect(page.locator('[data-slot="oc-message"]').filter({hasText:"Named by the test model"})).toHaveCount(0);
    const titles=model.seen.filter(forTitle);
    expect(titles).toHaveLength(1);
    expect(titles[0].body?.messages).toHaveLength(1);
    expect(titles[0].body?.reasoning_effort).toBe("none");
  }finally{model.close()}
});

test("a title that fails leaves the chat alone",async({page})=>{
  const model=await fakeModel();
  try{
    await connect(page,model.url);
    const failed=page.waitForResponse(response=>response.status()===500);
    await send(page,"A nameless chat");
    await failed;
    await expect(page.locator(".chat")).toContainText("Streaming from the test model");
    await page.waitForTimeout(500);
    await expect(named(page,"A nameless chat")).toBeVisible();
    await expect(page.locator(".notice")).toContainText("Live");
    await expect(page.locator(".notice")).not.toContainText("interrupted");
    await expect(page.locator(".companion")).not.toHaveAttribute("data-mood","dizzy");
    await expect(page.locator(".chat").getByRole("alert")).toHaveCount(0);
  }finally{model.close()}
});
