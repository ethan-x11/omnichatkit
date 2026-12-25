import {expect,test,type Page} from "@playwright/test";
import {gallery,intent,prompts,simulate,starters} from "../lib/simulation";
import {fakeModel} from "./servers";

const suggestions=(page:Page)=>page.getByRole("group",{name:"Suggestions"});
const starter=(page:Page,name:string)=>suggestions(page).getByRole("button",{name,exact:true});
const message=(page:Page)=>page.getByLabel("Message",{exact:true});
const replies=(page:Page)=>page.getByRole("article",{name:"Omni",exact:true});
async function choose(page:Page,label:RegExp,value:string){
  await page.locator(".inspector").getByLabel(label).selectOption(value);
}

test("scripted replies answer every starter, and a connected model gets the same request",async()=>{
  for(const {label,prompt,slug} of starters){
    const messages=[{role:"user",content:prompt}];
    const body=await simulate(JSON.stringify({threadId:"t",runId:"r",messages}),new AbortController().signal).text();
    const events=body.split("\n\n").filter(Boolean).map(line=>JSON.parse(line.slice(6)));
    const example=gallery.find(item=>item.slug===slug);
    // Only "What can you do?" is answered by the list of things the script can do.
    expect(events.map(({delta})=>delta??"").join(""),label).toContain(example?.name??"This is a scripted demo.");
    expect(events.some(({name})=>name==="a2ui"),label).toBe(!!slug);
    expect(intent(messages).kind,label).toBe(slug?"interface":"chat");
    expect(prompts.flat(),"not a second scenario button").not.toContain(prompt);
  }
});

test("an empty chat shows the brand and starters, and a starter is sent at once",async({page})=>{
  await page.goto("/demo");
  const chat=page.locator(".chat");
  await expect(chat.getByText("Replies with text, forms and charts")).toBeVisible();
  await expect(chat.getByText("What would you like to try?")).toBeVisible();
  await expect(chat.getByText("AI can make mistakes. Bookings here are simulated.")).toBeVisible();
  await expect(chat.locator(".brand-mark:visible")).toHaveCount(2);
  await expect(suggestions(page).getByRole("button")).toHaveText(starters.map(({label})=>label));

  // The message box is the demo's own. Starters step aside while someone writes in it.
  await message(page).fill("Hi");
  await expect(suggestions(page)).toHaveCount(0);
  await message(page).fill("");
  await starter(page,"Track a flight").click();
  await expect(chat.getByRole("article",{name:"You"})).toContainText("Show a flight status card");
  await expect(replies(page)).toContainText("Vienna");
  await expect(suggestions(page)).toHaveCount(0);
  await expect(message(page)).toHaveValue("");
  await expect(page.getByRole("group",{name:"Session list"}).getByRole("button",{name:"Flight Status",exact:true})).toBeVisible();

  await page.getByRole("button",{name:"Weather",exact:true}).click();
  await expect(replies(page)).toHaveCount(2);
  await expect(replies(page).last()).toContainText("Austin, TX");
  await page.getByLabel("Clear conversations").click();
  await expect(suggestions(page)).toBeVisible();
});

test("a scenario button still starts an empty chat",async({page})=>{
  await page.goto("/demo");
  await expect(suggestions(page)).toBeVisible();
  await page.getByRole("button",{name:"Dashboard",exact:true}).click();
  await expect(replies(page)).toContainText("Support overview");
  await expect(suggestions(page)).toHaveCount(0);
});

test("a connected model answers a starter itself",async({page})=>{
  const model=await fakeModel();
  try{
    await page.goto("/demo");
    await page.getByRole("button",{name:"Connect model"}).click();
    const dialog=page.getByRole("dialog");
    await dialog.getByRole("radio",{name:/Custom/}).check();
    await dialog.getByLabel("Base URL").fill(model.url);
    await dialog.getByLabel("Model",{exact:true}).fill("test-model");
    await dialog.getByRole("button",{name:"Connect"}).click();
    await expect(dialog).toHaveCount(0);
    await starter(page,"Track a flight").click();
    await expect(replies(page)).toContainText("Card from the test model");
    await expect(replies(page)).not.toContainText("Vienna");
  }finally{model.close()}
});

test("interfaces are named after the request, not their ID",async({page})=>{
  await page.goto("/demo");
  await page.getByRole("button",{name:"Layout Settings"}).click();
  await choose(page,/^Surface/,"tabs");
  await page.getByRole("button",{name:"Layout Settings"}).click();
  const tabs=page.locator(".chat").getByRole("tab"),names=["Flight status card","Support dashboard","Support dashboard (2)","Music Player"];
  await starter(page,"Track a flight").click();
  await expect(tabs).toHaveText(names.slice(0,1));
  for(const count of [2,3]){
    await page.getByRole("button",{name:"Dashboard",exact:true}).click();
    await expect(tabs).toHaveText(names.slice(0,count));
    await expect(tabs.last()).toHaveAttribute("aria-selected","true");
    await expect(page.getByRole("button",{name:"Dashboard",exact:true})).toBeEnabled();
  }
  await page.getByLabel("Basic Catalog examples").selectOption("music-player");
  await expect(tabs).toHaveText(names);

  // The names come from the conversation, so they return with it.
  await page.getByRole("button",{name:"New chat"}).click();
  await expect(tabs).toHaveCount(0);
  await page.getByRole("group",{name:"Session list"}).getByRole("button",{name:"Flight Status",exact:true}).click();
  await expect(tabs).toHaveText(names);

  await page.getByRole("button",{name:"Layout Settings"}).click();
  await choose(page,/^Surface/,"modal");
  await page.locator(".chat").getByRole("button",{name:"Music Player",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Music Player"})).toBeVisible();
});

for(const layout of ["embedded","floating","drawer"])test(`the ${layout} chat fits a phone and a desktop`,async({page})=>{
  for(const width of [375,1440]){
    await page.setViewportSize({width,height:width<500?812:900});
    await page.goto("/demo");
    if(layout!=="embedded"){
      await page.getByRole("button",{name:"Layout Settings"}).click();
      await choose(page,/^Layout/,layout);
      // The playground asks for an open panel, so switching the layout must not leave it closed.
      await page.getByRole("dialog",{name:"OmniChatKit"}).getByRole("button",{name:"Close OmniChatKit"}).click();
      const open=page.getByRole("button",{name:"Open OmniChatKit"});
      await expect(open.locator(".brand-mark")).toBeVisible();
      await open.click();
    }
    const frame=layout==="embedded"?page.locator(".chat"):page.getByRole("dialog",{name:"OmniChatKit"});
    await expect(frame.getByText("Replies with text, forms and charts")).toBeVisible();
    await expect(frame.getByText("What would you like to try?")).toBeVisible();
    const inside=async(part:ReturnType<Page["locator"]>)=>{
      await expect(part).toBeVisible();
      const [outer,box]=[(await frame.boundingBox())!,(await part.boundingBox())!];
      expect(box.x,`${width}`).toBeGreaterThanOrEqual(outer.x);
      expect(box.x+box.width,`${width}`).toBeLessThanOrEqual(outer.x+outer.width);
      expect(box.y+box.height,`${width}`).toBeLessThanOrEqual(outer.y+outer.height+1);
    };
    for(const {label} of starters)await inside(starter(page,label));
    await inside(message(page));
    await inside(frame.getByText("AI can make mistakes."));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth),"no sideways scrolling").toBe(width);
    await starter(page,"Plan my day").click();
    await expect(replies(page)).toContainText("Q1 roadmap review");
  }
});
