export type Vec={x:number;y:number};
export type Mode="home"|"trail"|"return"|"nap";
export type Body=Vec&{vx:number;vy:number;mode:Mode};
export type Sample=Vec&{t:number};

export const reach=85;
export const catchRadius=200;
export const settleAfter=1600;
export const napAfter=25000;
const cooldown=900;
const wander=140;

export type Input={
  now:number;
  pointer:Vec|null;
  // Distance covered by the pointer in the last moments. Small jitters should not call him over.
  travel:number;
  movedAt:number;
  // The last scroll, key press, drag or field focus.
  interruptedAt:number;
  home:Vec;
  viewport:{width:number;height:number};
  size:number;
  // Stay home. Set while his note is open, on touch screens and when tucked away.
  calm:boolean;
  // Skip springs altogether for people who prefer reduced motion.
  still:boolean;
  // Idle time before he nods off.
  patience:number;
  // Radians per second around a resting pointer.
  orbit:number;
};

const distance=(a:Vec,b:Vec)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(value:number,low:number,high:number)=>Math.min(Math.max(value,low),Math.max(low,high));

function nextMode(body:Body,input:Input):Mode{
  const {now,pointer,home}=input;
  const away=pointer?distance(pointer,home):0;
  const free=!input.calm&&!input.still&&pointer&&now-input.interruptedAt>cooldown&&now-input.movedAt<settleAfter;
  if(free&&(body.mode==="trail"?away>catchRadius:away>catchRadius+40&&input.travel>wander))return "trail";
  if(body.mode==="trail")return "return";
  if(body.mode==="return")return distance(body,home)<1&&Math.hypot(body.vx,body.vy)<8?"home":"return";
  return now-Math.max(input.movedAt,input.interruptedAt)>input.patience?"nap":"home";
}

// Stand at arm's length on his own side of the pointer. Slide around it when an edge is in the way.
export function besidePointer(body:Vec,input:Pick<Input,"viewport"|"size">,pointer:Vec,turn=0):Vec{
  const margin=input.size*.6;
  const inside=({x,y}:Vec)=>x>=margin&&y>=margin&&x<=input.viewport.width-margin&&y<=input.viewport.height-margin;
  const facing=(distance(body,pointer)<1?-Math.PI/4:Math.atan2(body.y-pointer.y,body.x-pointer.x))+turn;
  for(const slide of [0,.5,-.5,1,-1,1.6,-1.6,2.3,-2.3,Math.PI]){
    const spot={x:pointer.x+reach*Math.cos(facing+slide),y:pointer.y+reach*Math.sin(facing+slide)};
    if(inside(spot))return spot;
  }
  return {
    x:clamp(pointer.x+reach*Math.cos(facing),margin,input.viewport.width-margin),
    y:clamp(pointer.y+reach*Math.sin(facing),margin,input.viewport.height-margin),
  };
}

export function step(body:Body,input:Input,dt:number):Body{
  const mode=nextMode(body,input);
  if(input.still)return {...input.home,vx:0,vy:0,mode:mode==="nap"?"nap":"home"};
  const trailing=mode==="trail"&&input.pointer;
  const target=trailing?besidePointer(body,input,input.pointer!,input.orbit*.35):input.home;
  const stiffness=trailing?46:30,damping=trailing?9:9.6;
  let {x,y,vx,vy}=body;
  // Substeps keep the spring stable after a dropped frame.
  const steps=Math.max(1,Math.ceil(dt/.008)),h=dt/steps;
  for(let i=0;i<steps;i++){
    vx+=(stiffness*(target.x-x)-damping*vx)*h;
    vy+=(stiffness*(target.y-y)-damping*vy)*h;
    x+=vx*h;y+=vy*h;
  }
  return {x,y,vx,vy,mode};
}

export const atRest=(body:Body,home:Vec)=>
  (body.mode==="home"||body.mode==="nap")&&distance(body,home)<.3&&Math.hypot(body.vx,body.vy)<1;

// Hand angles in degrees below the horizontal. Each side is mirrored, so positive always means down.
export const restingHands={left:16,right:26};
export type Hands=typeof restingHands;

// Hands lag behind the body: they stream back when he flies sideways and lift when he drops.
export function swing(velocity:Vec):Hands{
  const hang=(side:1|-1,rest:number)=>{
    const angle=rest*Math.PI/180;
    const x=Math.max(.2,Math.cos(angle)-side*clamp(velocity.x/800,-1,1));
    const y=Math.sin(angle)-clamp(velocity.y/800,-1,1);
    return clamp(Math.atan2(y,x)*180/Math.PI,-75,75);
  };
  return {left:hang(-1,restingHands.left),right:hang(1,restingHands.right)};
}

const memory=1800;
export function remember(samples:Sample[],next:Sample):Sample[]{
  const recent=samples.filter(sample=>next.t-sample.t<memory);
  const last=recent.at(-1);
  // Dense samples only add noise to the turning angle.
  return last&&distance(last,next)<6?recent:[...recent,next];
}

export function travelled(samples:Sample[],now:number,window=600){
  const recent=samples.filter(sample=>now-sample.t<window);
  return recent.slice(1).reduce((sum,sample,i)=>sum+distance(sample,recent[i]),0);
}

function reversals(samples:Sample[],axis:"x"|"y"){
  let turns=0,extreme=samples[0]?.[axis]??0,direction=0;
  for(const sample of samples){
    const move=sample[axis]-extreme;
    if(direction===0){
      if(Math.abs(move)>24){direction=Math.sign(move);extreme=sample[axis]}
    }else if(move*direction>0)extreme=sample[axis];
    else if(Math.abs(move)>24){turns++;direction=-direction;extreme=sample[axis]}
  }
  return turns;
}

export function gesture(samples:Sample[]):"shake"|"circle"|null{
  const now=samples.at(-1)?.t??0;
  const quick=samples.filter(sample=>now-sample.t<900);
  if(Math.max(reversals(quick,"x"),reversals(quick,"y"))>=4)return "shake";
  let turning=0;
  for(let i=2;i<samples.length;i++){
    const [a,b,c]=samples.slice(i-2,i+1);
    const u={x:b.x-a.x,y:b.y-a.y},v={x:c.x-b.x,y:c.y-b.y};
    const angle=Math.atan2(u.x*v.y-u.y*v.x,u.x*v.x+u.y*v.y);
    // A sharp corner is a change of mind, not part of a circle.
    if(Math.abs(angle)<1.8)turning+=angle;
  }
  return Math.abs(turning)>Math.PI*3.6?"circle":null;
}

// Page components announce what happened. They do not need to know who is listening.
export type Signal="copied"|"busy"|"done"|"failed";
const channel="omni-companion";
export function signal(type:Signal){
  window.dispatchEvent(new CustomEvent<Signal>(channel,{detail:type}));
}
export function onSignal(listen:(type:Signal)=>void){
  const handle=(event:Event)=>listen((event as CustomEvent<Signal>).detail);
  window.addEventListener(channel,handle);
  return ()=>window.removeEventListener(channel,handle);
}
