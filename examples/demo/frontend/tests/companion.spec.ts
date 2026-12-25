import {expect,test,type Page} from "@playwright/test";
import examples from "../generated/examples.json";
import {besidePointer,gesture,napAfter,reach,remember,settleAfter,restingHands,step,swing,travelled,type Body,type Input,type Sample} from "../lib/companion";
import {everyTip,tipsFor} from "../lib/companion-tips";
import {findSections,sections} from "../lib/guides";
import {guides,serveGuides,source} from "./guides";

// Headless Chromium hides scrollbars by default. Real ones take space that he must stay out of.
test.use({launchOptions:{ignoreDefaultArgs:["--hide-scrollbars"]}});

const viewport={width:1280,height:850};
const home={x:1220,y:795};
const resting:Body={...home,vx:0,vy:0,mode:"home"};
const input=(change:Partial<Input>):Input=>({
  now:10000,pointer:{x:500,y:400},travel:400,movedAt:10000,interruptedAt:0,
  home,viewport,size:76,calm:false,still:false,patience:napAfter,orbit:0,...change,
});
function run(body:Body,seconds:number,at:(time:number)=>Input){
  for(let t=0;t<seconds;t+=1/60)body=step(body,at(t),1/60);
  return body;
}
const gap=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const all=sections(guides);

test.describe("movement",()=>{
  const following=()=>run(resting,2,()=>input({}));

  test("follows a moving pointer at arm's length",()=>{
    const body=following();
    expect(body.mode).toBe("trail");
    expect(gap(body,{x:500,y:400})).toBeCloseTo(reach,0);
  });

  test("ignores small movements and a pointer close to his home",()=>{
    expect(step(resting,input({travel:40}),1/60).mode).toBe("home");
    expect(step(resting,input({pointer:{x:1150,y:760}}),1/60).mode).toBe("home");
  });

  test("goes home when the pointer rests, the page is used, or he is approached there",()=>{
    const reasons:Partial<Input>[]=[
      {now:10000+settleAfter+1},{interruptedAt:9900},{pointer:{x:1150,y:760}},{pointer:null},{calm:true},
    ];
    for(const reason of reasons){
      const body=run(following(),4,()=>input(reason));
      expect(body.mode,JSON.stringify(reason)).toBe("home");
      expect(gap(body,home)).toBeLessThan(1);
    }
  });

  test("stays inside the window and still keeps his distance",()=>{
    for(const pointer of [{x:2,y:2},{x:1278,y:2},{x:2,y:848},{x:640,y:3},{x:4,y:425}]){
      const spot=besidePointer({x:640,y:425},{viewport,size:76},pointer);
      expect(spot.x).toBeGreaterThan(38);expect(spot.x).toBeLessThan(viewport.width-38);
      expect(spot.y).toBeGreaterThan(38);expect(spot.y).toBeLessThan(viewport.height-38);
      expect(gap(spot,pointer)).toBeCloseTo(reach,0);
    }
  });

  test("a long frame does not throw him off the page",()=>{
    const body=run(resting,3,()=>input({}));
    const late=step(body,input({}),.05);
    expect(gap(late,body)).toBeLessThan(20);
  });

  test("naps after a quiet spell and wakes on movement",()=>{
    const later=10000+napAfter+1;
    const asleep=step(resting,input({now:later}),1/60);
    expect(asleep.mode).toBe("nap");
    expect(step(asleep,input({now:later,movedAt:later,travel:0}),1/60).mode).toBe("home");
  });

  test("lets his hands trail behind the way he moves",()=>{
    expect(swing({x:0,y:0}).left).toBeCloseTo(restingHands.left);
    expect(swing({x:0,y:0}).right).toBeCloseTo(restingHands.right);
    const right=swing({x:700,y:0}),falling=swing({x:0,y:700}),rising=swing({x:0,y:-700});
    expect(right.left).toBeLessThan(restingHands.left);
    expect(right.right).toBeGreaterThan(restingHands.right);
    for(const side of ["left","right"] as const){
      expect(falling[side]).toBeLessThan(0);
      expect(rising[side]).toBeGreaterThan(restingHands[side]);
      expect(Math.abs(swing({x:9000,y:9000})[side])).toBeLessThanOrEqual(75);
    }
  });

  test("never springs around for people who prefer reduced motion",()=>{
    expect(step({...resting,x:200},input({still:true}),1/60)).toEqual(resting);
  });
});

test.describe("gestures",()=>{
  const draw=(count:number,at:(i:number)=>[number,number])=>Array.from({length:count},(_,i)=>i)
    .reduce<Sample[]>((samples,i)=>{const [x,y]=at(i);return remember(samples,{x,y,t:i*16})},[]);

  test("tells shaking, circling and ordinary movement apart",()=>{
    expect(gesture(draw(50,i=>[600+60*Math.sin(i/2.4),400]))).toBe("shake");
    expect(gesture(draw(90,i=>[600+70*Math.cos(i/6),400+70*Math.sin(i/6)]))).toBe("circle");
    expect(gesture(draw(60,i=>[200+i*12,300+i*4]))).toBeNull();
    expect(gesture(draw(60,i=>[200+i*10,300+60*Math.sin(i/14)]))).toBeNull();
    expect(gesture([])).toBeNull();
  });

  test("measures recent travel only",()=>{
    const samples=draw(60,i=>[i*10,0]);
    expect(travelled(samples,59*16)).toBeCloseTo(370,-1);
    expect(travelled(samples,5000)).toBe(0);
  });
});

test.describe("suggestions",()=>{
  test("find the right guide section",()=>{
    const first=(query:string)=>findSections(all,query)[0]?.href;
    expect(first("approve a tool call")).toBe("/docs/04-tools-and-approvals#run-tools-and-ask-for-approval");
    expect(first("save chat history")).toBe("/docs/03-sessions-and-models#save-sessions");
    expect(first("How do I change colors?")).toBe("/docs/02-layouts-and-theming#theming");
    expect(first("connect ollama")).toBe("/docs/demo-setup#connect-a-model");
    expect(first("upload files")).toBe("/docs/03-sessions-and-models#accept-attachments");
    expect(first("rate limit")).toBe("/docs/08-server-and-macros#server-configuration");
  });

  test("return nothing for nonsense, filler words and empty questions",()=>{
    for(const query of ["qwerty zzz","how do I","","   ","???"])expect(findSections(all,query),query).toEqual([]);
  });

  test("only link to pages and headings that exist",()=>{
    const known=new Set([...all.map(section=>section.href),"/demo","/docs","/explorer",...examples.map(e=>"/explorer/examples/"+e.slug)]);
    for(const {path,tip} of everyTip()){
      for(const [,href] of tip.links??[]){
        expect.soft(known,tip.title).toContain(href.startsWith("#")?path.split("#")[0]+href:href);
      }
      if(path.includes("#"))expect.soft(known,tip.title).toContain(path);
    }
    for(const guide of guides)expect.soft(tipsFor("/docs/"+guide.slug),guide.slug).not.toBe(tipsFor("/docs"));
  });
});

// He picks a corner at random, so tests choose it for him.
const quietly=(page:Page,corner:"left"|"right"="right")=>page.addInitScript(corner=>{
  // Keep the values varied. Libraries build unique keys from them.
  const random=Math.random;
  Math.random=()=>random()/2+(corner==="left"?0:.5);
  if(!localStorage.getItem("omni-companion"))localStorage.setItem("omni-companion",'{"quiet":true}');
},corner);
const companion=(page:Page)=>page.locator(".companion");
const room=(page:Page)=>page.evaluate(()=>document.documentElement.clientWidth);
const settled=(page:Page)=>expect.poll(()=>companion(page).evaluate(async element=>{
  const before=element.style.transform;
  await new Promise(done=>setTimeout(done,120));
  return before!==""&&before===element.style.transform;
})).toBe(true);
const opener=(page:Page)=>page.getByRole("button",{name:"Tips and guide search"});

test.describe("on the site",()=>{
  test.beforeEach(async({page})=>{
    await page.route("https://**/*",route=>route.fulfill({status:204}));
    await serveGuides(page);
    page.on("pageerror",error=>{throw error});
  });

  test("every guide section can be linked to",async({page})=>{
    for(const guide of guides){
      await page.goto("/docs/"+guide.slug);
      await expect(page.locator(".prose h1")).toHaveText(guide.title);
      const ids=all.flatMap(({href})=>href.startsWith("/docs/"+guide.slug+"#")?[href.split("#")[1]]:[]);
      expect.soft(await page.evaluate(ids=>ids.filter(id=>!document.getElementById(id)),ids),guide.slug).toEqual([]);
    }
  });

  test("leaves the hero to the big bubble, then pops out on scroll",async({page})=>{
    await quietly(page);
    await page.goto("/");
    await expect(companion(page)).toHaveAttribute("data-hidden","true");
    await expect(opener(page)).toBeHidden();
    await page.locator("#features").evaluate(element=>element.scrollIntoView());
    await expect(opener(page)).toBeVisible();
    await page.evaluate(()=>scrollTo(0,0));
    await expect(opener(page)).toBeHidden();
  });

  test("stays with the visitor from page to page",async({page})=>{
    await quietly(page);
    await page.goto("/docs");
    await expect(opener(page)).toBeVisible();
    await companion(page).evaluate(element=>{element.dataset.same="yes"});
    await page.locator("header").getByRole("link",{name:"Package Explorer"}).click();
    await expect(page.locator(".workhead h1:visible")).toHaveText("Package Explorer");
    await expect(opener(page)).toBeVisible();
    await expect(companion(page)).toHaveAttribute("data-same","yes");
    await page.locator("header").getByRole("link",{name:"Home"}).click();
    await expect(opener(page)).toBeHidden();
  });

  test("trails the pointer without blocking clicks, then goes home on scroll",async({page})=>{
    await quietly(page);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.goto("/docs/02-layouts-and-theming");
    await settled(page);
    await expect(companion(page)).toHaveAttribute("data-mode","home");
    await page.mouse.move(300,300);
    await page.mouse.move(700,420,{steps:25});
    await expect(companion(page)).toHaveAttribute("data-mode","trail");
    expect(await companion(page).evaluate(element=>{
      const box=element.getBoundingClientRect();
      const x=Math.min(Math.max(box.x+box.width/2,0),innerWidth-1),y=Math.min(Math.max(box.y+box.height/2,0),innerHeight-1);
      return element.contains(document.elementFromPoint(x,y));
    })).toBe(false);
    await page.mouse.wheel(0,200);
    await expect(companion(page)).toHaveAttribute("data-mode",/return|home/);
    await expect(companion(page)).toHaveAttribute("data-mode","home");
    const box=(await companion(page).boundingBox())!;
    expect(box.x+box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y+box.height).toBeLessThanOrEqual(viewport.height);
    expect(box.x).toBeGreaterThan(1100);
  });

  for(const corner of ["left","right"] as const)test("settles, opens and tucks away at the bottom "+corner,async({page})=>{
    await quietly(page,corner);
    await page.goto("/docs/04-tools-and-approvals");
    await expect(companion(page)).toHaveAttribute("data-corner",corner);
    const wide=await room(page);
    expect(wide,"a visible scrollbar").toBeLessThan(viewport.width);
    const inside=async(locator:ReturnType<typeof companion>)=>{
      const box=(await locator.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(wide);
      expect(box.y+box.height).toBeLessThanOrEqual(viewport.height);
      expect(corner==="left"?box.x:wide-box.x-box.width).toBeLessThan(40);
    };
    await opener(page).click();
    await inside(companion(page));
    await inside(page.locator(".companion-note"));
    await page.getByRole("button",{name:"Tuck away"}).click();
    await expect.poll(async()=>{
      const box=(await companion(page).boundingBox())!;
      return Math.round(corner==="left"?box.x+box.width:wide-box.x);
    }).toBe(32);
    await page.getByRole("button",{name:"Bring the companion back"}).click();
    await expect(opener(page)).toBeVisible();
  });

  test("keeps both hands in view, even while he waves and moves about",async({page})=>{
    await page.emulateMedia({reducedMotion:"no-preference"});
    for(const corner of ["left","right"] as const){
      await quietly(page,corner);
      await page.goto("/docs");
      await expect(companion(page)).toHaveAttribute("data-corner",corner);
      await expect(companion(page)).toHaveAttribute("data-mood","wave");
      // The entrance rises from below the page, so only the sides matter here.
      const reached=await companion(page).evaluate(async element=>{
        let left=Infinity,right=-Infinity;
        const until=performance.now()+2600;
        while(performance.now()<until){
          for(const glove of element.querySelectorAll(".glove")){
            const box=glove.getBoundingClientRect();
            if(box.width){left=Math.min(left,box.left);right=Math.max(right,box.right)}
          }
          await new Promise(done=>requestAnimationFrame(done));
        }
        return {left,right};
      });
      expect(reached.left,corner).toBeGreaterThanOrEqual(0);
      expect(reached.right,corner).toBeLessThanOrEqual(await room(page));
    }
  });

  test("puts on glasses and reads along while someone scrolls",async({page})=>{
    await quietly(page);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.goto("/docs/05-a2ui-surfaces");
    await settled(page);
    await expect(page.locator(".mascot-book")).toBeHidden();
    await page.mouse.move(700,420);
    await page.mouse.wheel(0,500);
    await expect(companion(page)).toHaveAttribute("data-mood","read");
    await expect(page.locator(".mascot-glasses")).toBeVisible();
    await expect(page.locator(".mascot-book")).toBeVisible();
    const leaf=await companion(page).getAttribute("data-leaf");
    await page.mouse.wheel(0,500);
    await expect(companion(page)).not.toHaveAttribute("data-leaf",leaf!);
    // Still reading after the scrolling stops.
    await page.waitForTimeout(1500);
    await expect(companion(page)).toHaveAttribute("data-mood","read");
    await page.mouse.move(400,300);
    await page.mouse.move(750,420,{steps:25});
    await expect(companion(page)).toHaveAttribute("data-mode","trail");
    await expect(page.locator(".mascot-book")).toBeHidden();
  });

  test("does not mistake typing or a new page for reading",async({page})=>{
    await quietly(page);
    await page.goto("/docs/05-a2ui-surfaces#limit-links-and-media");
    await settled(page);
    await expect(companion(page)).not.toHaveAttribute("data-mood","read");
    await page.waitForTimeout(1300);
    await page.mouse.wheel(0,-600);
    await expect(companion(page)).toHaveAttribute("data-mood","read");
    await page.getByPlaceholder("Search guides").press("a");
    await expect(companion(page)).not.toHaveAttribute("data-mood","read");
  });

  test("picks a new corner when he sets off, and either one can come up",async({page})=>{
    await quietly(page,"right");
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.goto("/docs/02-layouts-and-theming");
    await expect(companion(page)).toHaveAttribute("data-corner","right");
    // He ignores the pointer for a moment after arriving.
    await settled(page);
    await page.evaluate(()=>{Math.random=()=>.1});
    await page.mouse.move(500,300);
    await page.mouse.move(800,420,{steps:25});
    await expect(companion(page)).toHaveAttribute("data-corner","left");
    await page.mouse.wheel(0,200);
    await expect.poll(async()=>(await companion(page).boundingBox())!.x).toBeLessThan(40);
  });

  test("leaves the end of the sidebar reachable from the left corner",async({page})=>{
    await quietly(page,"left");
    for(const path of ["/docs/10-chat-components","/explorer"]){
      await page.goto(path);
      await expect(companion(page)).toHaveAttribute("data-corner","left");
      const last=page.locator(".directory:not(.toc):visible a").last();
      await page.evaluate(()=>scrollTo({top:500,behavior:"instant"}));
      await page.locator(".directory:not(.toc):visible").evaluate(element=>{element.scrollTop=element.scrollHeight});
      const link=(await last.boundingBox())!,him=(await companion(page).boundingBox())!;
      expect(link.y+link.height,path).toBeLessThanOrEqual(him.y);
      await last.click();
      await expect(last).toHaveAttribute("aria-current","page");
    }
  });

  test("dresses for light and dark mode",async({page})=>{
    await quietly(page);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.goto("/docs");
    await expect(opener(page)).toBeVisible();
    for(const outfit of ["shades","nightcap"]){
      await page.getByRole("button",{name:"Toggle theme"}).click();
      await expect(companion(page)).toHaveAttribute("data-mood","gasp");
      await expect(companion(page)).toHaveAttribute("data-mood",outfit);
      await expect(page.locator(outfit==="shades"?".mascot-shades":".mascot-cap")).toBeVisible();
      await expect(page.locator(".ink-seam")).toHaveCount(0);
    }
    await expect(companion(page)).toHaveAttribute("data-mood","calm");
    await expect(page.locator(".mascot-shades,.mascot-cap").filter({visible:true})).toHaveCount(0);
  });

  test("changes outfit without the startle for reduced motion",async({page})=>{
    await quietly(page);
    await page.goto("/docs");
    await expect(opener(page)).toBeVisible();
    await page.getByRole("button",{name:"Toggle theme"}).click();
    await expect(companion(page)).toHaveAttribute("data-mood","shades",{timeout:800});
  });

  test("keeps still for reduced motion",async({page})=>{
    await quietly(page);
    await page.goto("/docs");
    await expect(opener(page)).toBeVisible();
    const place=()=>companion(page).evaluate(element=>element.style.transform);
    await expect.poll(place).not.toBe("");
    const before=await place();
    await page.mouse.move(200,200);
    await page.mouse.move(700,500,{steps:25});
    await expect(companion(page)).toHaveAttribute("data-mode","home");
    expect(await place()).toBe(before);
  });

  test("answers from the keyboard and hands focus back",async({page})=>{
    await quietly(page);
    await page.goto("/docs");
    await expect(page.getByRole("searchbox")).toHaveCount(1);
    await opener(page).focus();
    await page.keyboard.press("Enter");
    await expect(opener(page)).toHaveAttribute("aria-expanded","true");
    const field=page.getByLabel("What are you looking for?");
    await field.fill("qwerty zzz");
    await expect(page.getByRole("region",{name:"Suggestions"})).toContainText("Nothing matches that");
    await page.keyboard.press("Escape");
    await expect(field).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await field.fill("approve a tool call");
    await page.getByRole("link",{name:/Run tools and ask for approval/}).click();
    await expect(page).toHaveURL(/04-tools-and-approvals#run-tools-and-ask-for-approval$/);
    await expect(page.locator("#run-tools-and-ask-for-approval")).toBeInViewport();
    await expect(page.locator(".companion-note")).toHaveCount(0);
  });

  test("says so when GitHub cannot be reached, and searches once it can",async({page})=>{
    await quietly(page);
    await page.route(source,route=>route.abort());
    await page.goto("/docs");
    await opener(page).click();
    const field=page.getByLabel("What are you looking for?"),note=page.getByRole("region",{name:"Suggestions"});
    await field.fill("approve a tool call");
    await expect(note).toContainText("Search is unavailable");
    await serveGuides(page);
    await field.fill("");
    await field.fill("approve a tool call");
    await expect(page.getByRole("link",{name:/Run tools and ask for approval/})).toBeVisible();
  });

  test("offers one tip per page, and none once asked to be quiet",async({page})=>{
    test.setTimeout(60000);
    const note=page.locator(".companion-note");
    await page.goto("/docs");
    await expect(note).toContainText("New here?",{timeout:9000});
    await expect(note.getByRole("searchbox")).toHaveCount(0);
    await note.getByRole("button",{name:"Close suggestions"}).click();
    await opener(page).click();
    await page.getByRole("button",{name:"Only show tips when I click"}).click();
    await page.goto("/docs/09-troubleshooting");
    await expect(opener(page)).toBeVisible();
    await page.waitForTimeout(7000);
    await expect(note).toHaveCount(0);
    await opener(page).click();
    await expect(page.getByRole("button",{name:"Show tips on their own"})).toBeVisible();
  });

  test("tucks away, remembers it, and comes back",async({page})=>{
    await quietly(page);
    await page.goto("/docs");
    await opener(page).click();
    await page.getByRole("button",{name:"Tuck away"}).click();
    const back=page.getByRole("button",{name:"Bring the companion back"});
    await expect(back).toBeVisible();
    await page.reload();
    await expect(back).toBeVisible();
    await expect.poll(async()=>(await companion(page).boundingBox())!.x).toBeGreaterThan(await room(page)-40);
    await page.mouse.click(await room(page)-14,viewport.height-60);
    await expect(opener(page)).toBeVisible();
  });

  test("the note follows the site's theme",async({page})=>{
    await page.goto("/explorer");
    await opener(page).click();
    const note=page.locator(".companion-note"),papers:string[]=[];
    for(const theme of ["dark","light"]){
      if(theme==="light")await page.locator(".actions [aria-pressed]").press("Enter");
      await expect(page.locator(".site")).toHaveAttribute("data-theme",theme);
      await expect(note).toBeVisible();
      const [paper,ink,siteInk]=await note.evaluate(element=>{
        const own=getComputedStyle(element);
        return [own.backgroundColor,own.color,getComputedStyle(element.closest(".site")!).color];
      });
      expect(ink,theme).toBe(siteInk);
      papers.push(paper);
    }
    expect(papers[0]).not.toBe(papers[1]);
  });

  test("works when browser storage is blocked",async({page})=>{
    await page.addInitScript(()=>{
      for(const key of ["localStorage","sessionStorage"]){
        Object.defineProperty(window,key,{get(){throw new DOMException("Blocked","SecurityError")}});
      }
    });
    await page.goto("/docs");
    await opener(page).click();
    await page.getByRole("button",{name:"Next tip"}).click();
    await expect(page.locator(".companion-note")).toContainText("Already have a backend?");
    await page.getByRole("button",{name:"Tuck away"}).click();
    await expect(page.getByRole("button",{name:"Bring the companion back"})).toBeVisible();
  });

  for(const width of [375,768,1280])test("keeps clear of the playground's controls at "+width,async({page})=>{
    await quietly(page);
    await page.setViewportSize({width,height:780});
    await page.goto("/demo");
    await expect(opener(page)).toBeVisible();
    await expect(page.getByLabel("Message",{exact:true})).toBeVisible();
    const bottom=await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight);
    for(let y=0;y<=bottom+59;y+=60){
      await page.evaluate(y=>scrollTo({top:y,behavior:"instant"}),y);
      // Two frames let the driver measure and place him.
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const covered=await page.evaluate(()=>{
        // His hands reach past the button's own box.
        const parts=[...document.querySelectorAll(".companion,.companion .glove")].map(part=>part.getBoundingClientRect()).filter(part=>part.width>0);
        return [...document.querySelectorAll<HTMLElement>(".workhead button,.scenarios button,.scenarios select,.notice a,.notice button,[data-slot=oc-composer] button")]
          .filter(element=>{
            const box=element.getBoundingClientRect();
            return box.width>0&&parts.some(part=>box.left<part.right&&box.right>part.left&&box.top<part.bottom&&box.bottom>part.top);
          }).map(element=>element.textContent||element.getAttribute("aria-label"));
      });
      expect(covered,"at scroll "+y).toEqual([]);
    }
  });
});
