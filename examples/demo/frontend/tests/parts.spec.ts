import {expect,test,type Page} from "@playwright/test";

const version=(page:Page,name:string)=>page.getByRole("radiogroup",{name:"Chat version"}).getByRole("radio",{name,exact:true});
const example=(page:Page,name:string)=>page.locator(".scenarios").getByRole("button",{name,exact:true});
const replies=(page:Page)=>page.getByRole("article",{name:"Omni",exact:true});
const canvas=(page:Page)=>page.getByRole("region",{name:"Canvas"});
const tabs=(page:Page)=>canvas(page).getByRole("tab");
const label=(page:Page,name:string)=>page.locator(".parts").getByText(`<${name} />`,{exact:true});
async function change(page:Page,name:string){
  await version(page,name).check();
  await expect(page.locator(".parts")).toHaveCount(name==="OmniChat"?0:1);
}
/** Opens a saved chat. Without room for a column, the list is a dropdown. */
async function reopen(page:Page,name:string){
  const chat=page.getByRole("group",{name:"Session list"}).getByRole("button",{name,exact:true});
  if(page.viewportSize()!.width<500)await page.locator(".chat").getByRole("button",{name:"Sessions",exact:true}).click();
  await chat.click();
}

for(const width of [375,1440])test.describe(`at ${width} px`,()=>{
  test.use({viewport:{width,height:width<500?812:900}});
  test.afterEach(async({page})=>{
    expect(await page.evaluate(()=>document.documentElement.scrollWidth),"no sideways scrolling").toBe(width);
  });

  test("both versions answer, and the open chat keeps each card once",async({page})=>{
    await page.goto("/demo");
    await expect(version(page,"OmniChat")).toBeChecked();
    const widgets=page.locator(".chat .widget"),city=page.locator(".chat").getByText("Austin, TX",{exact:true});
    await example(page,"Dashboard").click();
    await expect(widgets).toHaveCount(4);

    await change(page,"Separate parts");
    await expect(replies(page)).toContainText("Support overview");
    await expect(widgets).toHaveCount(4);
    await expect(canvas(page).locator(".widget")).toHaveCount(4);
    await expect(tabs(page)).toHaveText(["Support dashboard"]);
    await example(page,"Weather").click();
    await expect(replies(page)).toHaveCount(2);
    await expect(city).toHaveCount(1);
    await expect(canvas(page)).toContainText("Austin, TX");

    await change(page,"OmniChat");
    await expect(replies(page)).toHaveCount(2);
    await expect(widgets).toHaveCount(4);
    await expect(city).toHaveCount(1);
    await example(page,"Streaming").click();
    await expect(replies(page).last()).toContainText("OmniChatKit is a React toolkit");
    await expect(replies(page)).toHaveCount(3);
  });

  test("a chat saved in one version reopens in the other, with what was entered",async({page})=>{
    await page.goto("/demo?example=advanced-form-validator");
    const email=page.locator(".chat").getByLabel("Email Address"),form="Advanced Form Validator";
    await email.fill("demo@example.org");
    await expect(version(page,"OmniChat")).toBeEnabled();
    await page.getByRole("button",{name:"New chat"}).click();
    await example(page,"Dashboard").click();
    await expect(page.locator(".chat .widget")).toHaveCount(4);

    await change(page,"Separate parts");
    await expect(page.locator(".chat .widget")).toHaveCount(4);
    await reopen(page,form);
    await expect(email).toHaveCount(1);
    await expect(email).toHaveValue("demo@example.org");
    await expect(page.locator(".chat .widget")).toHaveCount(0);
    await email.fill("other@example.org");

    await change(page,"OmniChat");
    await expect(email).toHaveCount(1);
    await expect(email).toHaveValue("other@example.org");
    // The redrawn form still works.
    await page.getByLabel("Zip Code").fill("12345");
    await page.locator(".chat").getByRole("checkbox").check();
    await page.getByRole("button",{name:"Submit Registration"}).click();
    const answer=page.locator(".chat").getByText("Demo action completed");
    await expect(answer).toBeVisible();
    await change(page,"Separate parts");
    await expect(answer).toHaveCount(1);
  });

  test("an approval works in separate parts, and holds the switch until it is answered",async({page})=>{
    await page.goto("/demo");
    await change(page,"Separate parts");
    await example(page,"Approval").click();
    const approve=page.getByRole("button",{name:"Approve",exact:true});
    await expect(approve).toBeVisible();
    await expect(page.getByRole("group",{name:"Approve “Reserve 2 seats”?"})).toContainText("reserveSeats");
    await expect(version(page,"OmniChat")).toBeDisabled();
    await approve.click();
    await expect(replies(page)).toContainText("Simulated reservation confirmed.");
    for(const name of ["OmniChat","Separate parts"]){
      await change(page,name);
      await expect(replies(page)).toContainText("Simulated reservation confirmed.");
      await expect(replies(page).getByRole("button",{name:/^Reserve 2 seats/})).toHaveCount(1);
      await expect(approve).toHaveCount(0);
    }
  });

  test("every part has its name, and the parts share one chat",async({page})=>{
    await page.goto("/demo");
    await change(page,"Separate parts");
    const parts=page.locator(".parts");
    for(const name of ["SessionControls","ChatManager","A2UICanvas"])await expect(label(page,name)).toBeVisible();
    await expect(parts.getByText("What would you like to try?")).toBeVisible();
    await expect(parts.getByText("AI can make mistakes. Bookings here are simulated.")).toBeVisible();
    await expect(canvas(page)).toContainText("Cards, forms and charts from the chat appear here.");
    await expect(parts.getByRole("button",{name:"New chat"})).toHaveCount(1);
    await expect(parts.getByRole("button",{name:"Sessions",exact:true})).toHaveCount(1);

    await page.getByRole("button",{name:"Think",exact:true}).click();
    await example(page,"Streaming").click();
    await expect(parts.locator('[data-slot="oc-reasoning"]')).toHaveCount(1);
    if(width<500)await parts.getByRole("button",{name:"Sessions",exact:true}).click();
    await expect(label(page,"SessionManager")).toBeVisible();
    await page.keyboard.press("Escape");
    await parts.getByRole("button",{name:"New chat"}).click();
    await expect(parts.getByText("What would you like to try?")).toBeVisible();
  });
});

test("the canvas opens the newest interface and keeps a tab that somebody picked",async({page})=>{
  await page.goto("/demo");
  await change(page,"Separate parts");
  await example(page,"Dashboard").click();
  await expect(tabs(page)).toHaveText(["Support dashboard"]);
  await page.getByLabel("Basic Catalog examples").selectOption("music-player");
  await expect(tabs(page)).toHaveText(["Support dashboard","Music Player"]);
  await expect(tabs(page).last()).toHaveAttribute("aria-selected","true");
  await tabs(page).first().click();
  await example(page,"Streaming").click();
  await expect(replies(page)).toHaveCount(3);
  await expect(tabs(page).first()).toHaveAttribute("aria-selected","true");
  await expect(canvas(page).locator(".widget")).toHaveCount(4);
  await page.getByLabel("Clear conversations").click();
  await expect(tabs(page)).toHaveCount(0);
});

test("Layout and Surface belong to OmniChat, the other settings to both",async({page})=>{
  await page.goto("/demo");
  await page.getByRole("button",{name:"Layout Settings"}).click();
  const setting=(name:RegExp)=>page.locator(".inspector").getByLabel(name);
  await setting(/^Theme/).selectOption("light");
  await change(page,"Separate parts");
  for(const name of [/^Layout/,/^Surface/])await expect(setting(name)).toHaveCount(0);
  for(const name of [/^Motion/,/^Accent/])await expect(setting(name)).toBeVisible();
  const root=page.locator(".parts").locator("xpath=ancestor::*[@data-omnichat-root][1]");
  await expect(root).toHaveAttribute("data-theme","light");
  await setting(/^Theme/).selectOption("high-contrast");
  await expect(root).toHaveAttribute("data-theme","high-contrast");
  await change(page,"OmniChat");
  await expect(setting(/^Layout/)).toHaveValue("embedded");
  await expect(setting(/^Theme/)).toHaveValue("high-contrast");
});
