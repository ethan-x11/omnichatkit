import {atRest,gesture,napAfter,onSignal,remember,restingHands,step,swing,travelled,type Body,type Hands,type Input,type Sample,type Vec} from "./companion";

export type Mood="calm"|"wave"|"poke"|"think"|"cheer"|"wink"|"gasp"|"shades"|"nightcap"|"giggle"|"dizzy"|"hop"|"read"|"nap";
export type Situation={path:string;open:boolean;tucked:boolean};
type Report={hidden(value:boolean):void;section(id:string):void};
export type Driver=ReturnType<typeof drive>;

// Moods without an entry leave his hands to swing with his movement.
type Glove="rest"|"open"|"point"|"thumb";
const gestures:Partial<Record<Mood,Hands&{gloves?:[left:Glove,right:Glove]}>>={
  wave:{left:20,right:-42,gloves:["rest","open"]},cheer:{left:-58,right:-58,gloves:["open","open"]},
  hop:{left:-34,right:-34,gloves:["open","open"]},gasp:{left:-40,right:-40,gloves:["open","open"]},
  dizzy:{left:-8,right:-8,gloves:["open","open"]},giggle:{left:34,right:40},
  wink:{left:22,right:4,gloves:["rest","thumb"]},shades:{left:24,right:8,gloves:["rest","thumb"]},
  nightcap:{left:-24,right:-14},think:{left:30,right:12},nap:{left:46,right:58},
};
const noteWidth=330,edge=12,header=78;
const typable="input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit]),textarea,select,[contenteditable=true]";
// innerWidth counts the scrollbar, which would hide his hand.
const span=()=>document.documentElement.clientWidth;
const clamp=(value:number,limit:number)=>Math.max(-limit,Math.min(limit,value));

// Next keeps recent pages in the document with display:none. Only the current one has boxes.
export function visible<T extends Element>(selector:string):T|undefined{
  return [...document.querySelectorAll<T>(selector)].find(element=>element.getClientRects().length>0);
}
const center=(rect:DOMRect):Vec=>({x:rect.left+rect.width/2,y:rect.top+rect.height/2});

// Moves the companion without React renders. React only hears about visibility and the section being read.
export function drive(host:HTMLElement,figure:HTMLElement,root:HTMLElement,report:Report){
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const arms=[...host.querySelectorAll<SVGGElement>(".mascot-arm")];
  let situation:Situation={path:"",open:false,tucked:false};
  let body:Body|undefined;
  let home:Vec={x:0,y:0};
  let samples:Sample[]=[];
  let pointer:Vec|null=null,glance:Vec|null=null;
  let movedAt=0,interruptedAt=performance.now(),glanceUntil=0,gestureAt=0;
  let mood:Mood="calm",moodUntil=0,moodTimer=0,napTimer=0,themeTimer=0;
  let corner:"left"|"right"="right";
  let busy=false,hidden:boolean|undefined,section="";
  let reading=false,arrivedAt=0,scrolledFar=0,turnedAt=0;
  let frame=0,previous=0,stale=true,scrolled=window.scrollY,pull=0;
  let look:Vec={x:0,y:0},lean=0,hands:Hands={...restingHands};

  // Chosen as he sets off, so he can still be chased home to a corner that stays put.
  function pickCorner(){corner=Math.random()<.5?"left":"right";stale=true}

  function place(size:number){
    const width=span(),height=innerHeight;
    host.dataset.snug="false";
    // The playground fills the page with controls, so peek in halfway up and stay within its 4% margin.
    const aside=()=>{
      const margin=width*.04;
      // Fold away the hand that would reach out over the controls.
      host.dataset.snug=String(margin<48);
      return {x:width+size/2-Math.min(32,margin),y:height*.42};
    };
    if(situation.tucked)return situation.path==="/demo"?aside():{x:corner==="left"?32-size/2:width+size/2-32,y:height-size/2-22};
    if(situation.path==="/demo"){
      const title=visible<HTMLElement>(".workhead h1")?.getBoundingClientRect();
      if(title&&title.bottom>header+30)return {x:Math.min(title.right+size/2+26,width-size/2-12),y:title.top+title.height/2};
      return aside();
    }
    return {x:corner==="left"?size/2+24:width-size/2-24,y:height-size/2-20};
  }

  function measure(){
    stale=false;
    const size=host.offsetWidth;
    const hero=visible(situation.path==="/"?".hero":".lost");
    if(hero||situation.path!=="/"){
      // Different thresholds stop him flickering in and out around one scroll position.
      const next=!!hero&&hero.getBoundingClientRect().bottom>innerHeight*(hidden?.4:.5);
      if(next!==hidden){hidden=next;host.dataset.hidden=String(next);report.hidden(next)}
    }
    const art=hidden&&visible(".art,.lost-bubble")?.getBoundingClientRect();
    home=art?center(art):place(size);
    if(art)home.y=Math.max(home.y,size);
    // Sidebars read this to end above him.
    host.dataset.corner=hidden||situation.tucked||situation.path==="/demo"?"none":corner;
    if(!hidden){
      const below=home.y<innerHeight/2;
      const beside=situation.path==="/demo"&&span()-home.x>noteWidth+430;
      const width=Math.min(noteWidth,span()-edge*2);
      const x=beside?home.x+size/2+14:below||home.x<span()/2?home.x-size/2:home.x+size/2-width;
      root.style.setProperty("--note-x",Math.max(edge,Math.min(x,span()-edge-width))+"px");
      root.style.setProperty("--note-top",below?(beside?header+8:home.y+size/2+10)+"px":"auto");
      root.style.setProperty("--note-bottom",below?"auto":innerHeight-home.y+size/2+12+"px");
    }
    let current="";
    if(situation.path.startsWith("/docs/")){
      for(const heading of document.querySelectorAll<HTMLElement>(".prose h2")){
        if(!heading.getClientRects().length)continue;
        if(heading.getBoundingClientRect().top>innerHeight*.45)break;
        current=heading.id;
      }
    }
    if(current!==section){section=current;report.section(current)}
  }

  function feel(now:number,resting:boolean):Mood{
    if(now<moodUntil)return mood;
    if(busy)return "think";
    if(body?.mode==="nap")return "nap";
    // Read along once he is back in his corner.
    if(reading&&body&&!situation.open&&host.dataset.corner!=="none"&&Math.hypot(body.x-home.x,body.y-home.y)<30)return "read";
    // Alternate between prodding a resting pointer and circling it.
    return resting&&Math.floor(movedAt/1000)%2===0?"poke":"calm";
  }

  function tick(now:number){
    const dt=Math.min(.05,Math.max(0,(now-previous)/1000));
    previous=now;
    if(stale)measure();
    const size=host.offsetWidth;
    // The first appearance rises from below the page edge.
    body??={x:home.x,y:hidden?home.y:innerHeight+size,vx:0,vy:0,mode:"home"};
    if(situation.open)interruptedAt=now;
    const resting=body.mode==="trail"&&now-movedAt>420;
    const input:Input={
      now,pointer,movedAt,interruptedAt,home,size,travel:travelled(samples,now),
      viewport:{width:span(),height:innerHeight},
      calm:situation.open||situation.tucked||!!hidden,still:motion.matches,
      patience:reading?napAfter*3:napAfter,
      orbit:resting&&Math.floor(movedAt/1000)%2===1?2.6:0,
    };
    const before=body.mode;
    body=step(body,input,dt);
    if(body.mode==="trail"&&before!=="trail"){pickCorner();reading=false}
    host.dataset.mode=body.mode;
    const nextMood=feel(now,resting);
    if(host.dataset.mood!==nextMood)host.dataset.mood=nextMood;

    const target=now<glanceUntil?glance:pointer;
    const wanted={x:0,y:0};
    if(target&&body.mode!=="nap"&&!input.still){
      const dx=target.x-body.x,dy=target.y-body.y,length=Math.hypot(dx,dy);
      const strength=Math.min(1,length/90)/Math.max(1,length);
      wanted.x=dx*strength;wanted.y=dy*strength;
    }
    if(nextMood==="read"){wanted.x=0;wanted.y=.6}
    const pose=gestures[nextMood];
    let reachFor:Hands=pose??swing({x:body.vx,y:body.vy});
    let gloves:[Glove,Glove]=pose?.gloves??(body.mode==="trail"&&!resting?["open","open"]:["rest","rest"]);
    if(nextMood==="poke"&&pointer){
      // Point with whichever hand is nearer.
      const dx=pointer.x-body.x,angle=Math.atan2(pointer.y-body.y,Math.abs(dx))*180/Math.PI;
      reachFor=dx<0?{...reachFor,left:angle}:{...reachFor,right:angle};
      gloves=dx<0?["point","rest"]:["rest","point"];
    }
    const ease=input.still?1:1-Math.exp(-9*dt);
    look={x:look.x+(wanted.x-look.x)*ease,y:look.y+(wanted.y-look.y)*ease};
    for(const arm of arms){
      const glove=gloves[arm.dataset.side==="left"?0:1];
      if(arm.dataset.hand!==glove)arm.dataset.hand=glove;
    }
    const quick=input.still?1:1-Math.exp(-14*dt);
    hands={left:hands.left+(reachFor.left-hands.left)*quick,right:hands.right+(reachFor.right-hands.right)*quick};
    host.style.setProperty("--left-hand",hands.left.toFixed(2));
    host.style.setProperty("--right-hand",hands.right.toFixed(2));
    pull*=Math.exp(-7*dt);
    const settledLean=situation.tucked?(home.x<span()/2?13:-13):0;
    lean+=(clamp(body.vx*.022,17)+settledLean+look.x*3-lean)*ease;
    host.style.transform=`translate(${(body.x-host.offsetWidth/2).toFixed(2)}px,${(body.y-host.offsetHeight/2).toFixed(2)}px)`;
    host.style.setProperty("--look-x",look.x.toFixed(3));
    host.style.setProperty("--look-y",look.y.toFixed(3));
    // The painted side swings the opposite way to his gaze, as it does on the hero sculpture.
    host.style.setProperty("--turn-x",(-2.5-look.x*1.4).toFixed(3));
    host.style.setProperty("--turn-y",(.4-look.y*1.1).toFixed(3));
    figure.style.transform=`translateY(${(pull*9).toFixed(2)}px) rotate(${lean.toFixed(2)}deg) scale(${(1-Math.abs(pull)*.11).toFixed(3)},${(1+Math.abs(pull)*.17).toFixed(3)})`;

    const quiet=atRest(body,home)&&Math.abs(reachFor.left-hands.left)+Math.abs(reachFor.right-hands.right)<.2&&Math.abs(pull)<.004&&Math.hypot(wanted.x-look.x,wanted.y-look.y)<.004
      &&Math.abs(clamp(body.vx*.022,17)+settledLean+look.x*3-lean)<.05;
    if(quiet){
      frame=0;
      if(body.mode!=="nap"&&!situation.open){
        clearTimeout(napTimer);
        napTimer=window.setTimeout(wake,Math.max(50,input.patience-(now-Math.max(movedAt,interruptedAt))+20));
      }
    }else frame=requestAnimationFrame(tick);
  }

  function wake(){
    if(frame||document.hidden)return;
    previous=performance.now();
    frame=requestAnimationFrame(tick);
  }
  function react(next:Mood,duration:number){
    clearTimeout(themeTimer);
    mood=next;
    moodUntil=performance.now()+duration;
    clearTimeout(moodTimer);
    moodTimer=window.setTimeout(wake,duration+20);
    wake();
  }
  function interrupt(){interruptedAt=performance.now();wake()}
  function glanceAt(point:Vec,duration:number){glance=point;glanceUntil=performance.now()+duration}

  const stop=new AbortController();
  const listen={signal:stop.signal,passive:true,capture:true};
  window.addEventListener("pointermove",event=>{
    if(event.pointerType!=="mouse")return;
    const now=performance.now();
    pointer={x:event.clientX,y:event.clientY};
    movedAt=now;
    samples=remember(samples,{...pointer,t:now});
    // Someone is selecting text or dragging a slider.
    if(event.buttons)interruptedAt=now;
    const near=body&&!hidden&&Math.hypot(pointer.x-body.x,pointer.y-body.y)<300;
    if(near&&now-gestureAt>2600&&!motion.matches){
      const found=gesture(samples);
      if(found){
        gestureAt=now;samples=[];
        react(found==="shake"?"giggle":"dizzy",found==="shake"?1300:2000);
      }
    }
    wake();
  },listen);
  document.documentElement.addEventListener("pointerleave",()=>{pointer=null;samples=[];wake()},{signal:stop.signal});
  window.addEventListener("pointerdown",event=>{
    if(event.pointerType!=="mouse"){
      glanceAt({x:event.clientX,y:event.clientY},1400);
      movedAt=performance.now();
    }
    if(performance.now()>moodUntil)react("hop",560);
  },listen);
  window.addEventListener("scroll",event=>{
    stale=true;
    if(event.target===document){
      const distance=Math.abs(window.scrollY-scrolled);
      // Arriving on a page can scroll it too. That is not reading.
      if(performance.now()-arrivedAt>1200){
        scrolledFar+=distance;
        reading||=scrolledFar>60;
        if(reading&&scrolledFar-turnedAt>320){
          turnedAt=scrolledFar;
          host.dataset.leaf=host.dataset.leaf==="even"?"odd":"even";
        }
      }
      pull=clamp(pull+(window.scrollY-scrolled)/260,1);
      scrolled=window.scrollY;
      if(motion.matches)pull=0;
    }
    interrupt();
  },listen);
  window.addEventListener("keydown",event=>{
    if(event.target instanceof HTMLElement&&event.target.matches(typable)){
      glanceAt(center(event.target.getBoundingClientRect()),1600);
      reading=false;
      interrupt();
    }
  },listen);
  window.addEventListener("focusin",event=>{
    if(event.target instanceof HTMLElement&&event.target.matches(typable))interrupt();
    // Keyboard users should find him where he can be pressed.
    if(host.contains(event.target as Node))interrupt();
  },listen);
  const refresh=()=>{stale=true;wake()};
  window.addEventListener("resize",refresh,listen);
  motion.addEventListener("change",refresh,{signal:stop.signal});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){cancelAnimationFrame(frame);frame=0}
    else refresh();
  },{signal:stop.signal});
  // Pages can arrive after the address changes. Their size tells us when they have.
  const page=new ResizeObserver(refresh);
  const main=document.getElementById("main");
  if(main)page.observe(main);
  const unsubscribe=onSignal(type=>{
    if(type==="copied")react("wink",1500);
    if(type==="busy"){busy=true;wake()}
    if(type==="done"){busy=false;react("cheer",1200)}
    if(type==="failed"){busy=false;react("dizzy",1800)}
  });

  return {
    react,
    light(on:boolean){
      const settle=()=>react(on?"shades":"nightcap",2900);
      if(motion.matches){settle();return}
      // The ink takes a moment to reach him. Let him see it coming before he dresses for it.
      const button=visible(".actions [aria-pressed]");
      if(button)glanceAt(center(button.getBoundingClientRect()),900);
      react("gasp",950);
      themeTimer=window.setTimeout(settle,900);
    },
    set(next:Situation){
      if(next.path!==situation.path){
        react("wave",1700);
        interruptedAt=arrivedAt=performance.now();
        reading=false;scrolledFar=turnedAt=0;
        if(!next.tucked)pickCorner();
      }
      situation=next;
      refresh();
    },
    // Unasked advice should wait until nobody is typing, choosing or reading a dialog.
    available(){
      const active=document.activeElement;
      return !hidden&&!busy&&!document.hidden&&performance.now()-interruptedAt>1200
        &&!(active instanceof HTMLElement&&active.matches(typable))
        &&!visible("[role=dialog],[role=alertdialog],dialog[open]")
        &&(situation.path!=="/demo"||span()-home.x>noteWidth+430);
    },
    stop(){
      stop.abort();page.disconnect();unsubscribe();
      cancelAnimationFrame(frame);clearTimeout(moodTimer);clearTimeout(napTimer);clearTimeout(themeTimer);
    },
  };
}
