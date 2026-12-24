"use client";
import {Moon,Sun} from "lucide-react";
import {flushSync} from "react-dom";
import {useRef} from "react";

const duration=1250;
const tau=Math.PI*2;
const spokes=Array.from({length:180},(_,i)=>{
  const a=i*tau/180;
  return {a,x:Math.cos(a),y:Math.sin(a)};
});

function spread(button:HTMLButtonElement,light:boolean,commit:()=>void){
  const rect=button.getBoundingClientRect();
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const w=innerWidth,h=innerHeight;
  const reach=Math.hypot(Math.max(x,w-x),Math.max(y,h-y))*1.14;
  const root=document.documentElement;
  const accent=getComputedStyle(root).getPropertyValue("--site-accent").trim();
  const layer=document.createElement("canvas");
  layer.className="ink-seam";
  const scale=Math.min(1.5,devicePixelRatio);
  layer.width=w*scale;
  layer.height=h*scale;
  const ctx=layer.getContext("2d");
  if(!ctx){commit();return Promise.resolve()}
  ctx.scale(scale,scale);
  document.body.append(layer);
  const color=light?"#fcf8e9":"#0e0f0c";
  const hasSnapshot=typeof document.startViewTransition==="function";

  function draw(t:number){
    const c=ctx!;
    const p=.26*t+.74*t*t*(3-2*t);
    const radius=13+reach*p;
    const thickness=Math.min(26,radius*.17)*(1-.7*p);
    const edge=spokes.map(({a,x:dx,y:dy})=>{
      // Superimpose travelling waves. Taper the irregularity as the last corner fills.
      const displacement=(Math.sin(5*a+5*t)+.55*Math.sin(9*a-7*t)+.28*Math.cos(17*a+4*t))*
        Math.min(48,radius*.105)*(1-t*t);
      const r=radius+displacement;
      return {dx,dy,r,x:x+r*dx,y:y+r*dy};
    });
    root.style.setProperty("--ink-clip","polygon("+edge.map(v=>v.x.toFixed(1)+"px "+v.y.toFixed(1)+"px").join(",")+")");
    c.clearRect(0,0,w,h);
    c.lineJoin="round";
    c.globalAlpha=Math.min(1,(1-t)*10);
    const outline=(inset:number)=>{
      c.beginPath();
      for(const v of edge)c.lineTo(v.x-inset*v.dx,v.y-inset*v.dy);
      c.closePath();
    };
    outline(0);
    if(!hasSnapshot){c.fillStyle=color;c.fill()}
    const shade=c.createLinearGradient(x-radius,y-radius,x+radius,y+radius);
    shade.addColorStop(0,"#ffffffdd");
    shade.addColorStop(.36,light?"#eee7d9":"#4a4e3b");
    shade.addColorStop(.61,light?"#fff9ec":"#11130b");
    shade.addColorStop(1,"#090a05");
    c.shadowColor="#0007";c.shadowBlur=12;c.shadowOffsetY=6;
    c.strokeStyle=shade;c.lineWidth=thickness;c.stroke();
    c.shadowBlur=0;c.shadowOffsetY=0;c.shadowColor="transparent";
    outline(thickness*.42);
    c.lineWidth=thickness*.65;c.strokeStyle=color;c.stroke();
    outline(-thickness*.36);
    c.lineWidth=1.8;c.strokeStyle=light?"#fffef8":accent+"ab";c.stroke();
    outline(thickness*1.4);
    c.lineWidth=1;c.strokeStyle=accent+"50";c.stroke();

    // Small droplets run ahead of the front and are swallowed by the next crest.
    for(let i=0;i<18;i++){
      const v=edge[(i*37)%edge.length];
      const lift=thickness*(1.1+.8*Math.sin(12*t+i));
      const px=v.x+lift*v.dx,py=v.y+lift*v.dy;
      const size=Math.max(.2,thickness*(.12+.1*Math.cos(i*7+t*9)));
      const droplet=c.createRadialGradient(px-size*.4,py-size*.4,0,px,py,size);
      droplet.addColorStop(0,"#ffffff");droplet.addColorStop(.4,color);droplet.addColorStop(1,light?"#c1bfa8":"#050600");
      c.fillStyle=droplet;c.beginPath();c.arc(px,py,size,0,tau);c.fill();
    }
  }

  return (async()=>{
    root.classList.add("ink-switch");
    draw(0);
    let applied=false;
    function apply(){
      if(!applied){applied=true;flushSync(commit)}
    }
    try{
      const transition=hasSnapshot?document.startViewTransition(apply):null;
      if(transition){
        try{await transition.ready}
        catch{apply();return}
      }
      await new Promise<void>(resolve=>{
        const start=performance.now();
        const paint=(now:number)=>{
          const progress=Math.min(1,Math.max(0,(now-start)/duration));
          draw(progress);
          if(progress<1)requestAnimationFrame(paint);
          else resolve();
        };
        requestAnimationFrame(paint);
      });
      apply();
      if(transition)transition.skipTransition();
      else await layer.animate([{opacity:1},{opacity:0}],{duration:250}).finished;
    }finally{
      layer.remove();
      root.classList.remove("ink-switch");
      root.style.removeProperty("--ink-clip");
    }
  })();
}

export function ThemeSwitch({light,toggle}:{light:boolean;toggle:(next:boolean)=>void}){
  const switching=useRef(false);
  return <button className="icon" aria-label="Toggle theme" aria-pressed={light} onClick={event=>{
    if(switching.current)return;
    const commit=()=>{
      toggle(!light);
      const next=light?"dark":"light";
      document.documentElement.dataset.theme=next;
      try{localStorage.setItem("omni-theme",next)}
      catch{console.warn("Theme preference could not be saved.")}
    };
    if(matchMedia("(prefers-reduced-motion: reduce)").matches){commit();return}
    switching.current=true;
    void spread(event.currentTarget,!light,commit).finally(()=>{switching.current=false});
  }}>{light?<Moon/>:<Sun/>}</button>;
}
