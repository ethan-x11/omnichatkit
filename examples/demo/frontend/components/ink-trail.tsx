"use client";

import {useEffect,useRef} from "react";
import {useAccent,useTheme} from "./shell";

type Point={x:number;y:number;vx:number;vy:number};
function point(x:number,y:number):Point{return {x,y,vx:0,vy:0}}

export function InkTrail({paused}:{paused:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const theme=useTheme();
  const accent=useAccent();
  useEffect(()=>{
    const el=canvas.current;
    if(!el||paused||!matchMedia("(any-pointer: fine)").matches)return;
    const ctx=el.getContext("2d");
    if(!ctx)return;
    let frame=0,previous=0,lastMove=0,lastDrop=0;
    const aim=point(0,0);
    const chain=Array.from({length:24},()=>point(0,0));
    const drops:(Point & {life:number})[]=[];
    const color=theme==="dark"?accent.bright:accent.deep;
    function resize(){
      const scale=Math.min(devicePixelRatio,1.75);
      el!.width=innerWidth*scale;
      el!.height=innerHeight*scale;
      ctx!.setTransform(scale,0,0,scale,0,0);
    }
    function paint(now:number){
      const c=ctx!;
      c.clearRect(0,0,innerWidth,innerHeight);
      const age=now-lastMove;
      if(age>780){frame=0;drops.length=0;return}
      const dt=Math.max(.15,Math.min(1.4,(now-previous)/16.667));
      previous=now;
      const fade=Math.max(0,1-age/620);
      // A damped chain lags behind the mouse. Its normal gives each ink filament its own curl.
      let head=aim;
      for(const p of chain){
        const spring=.48*dt;
        const drag=Math.pow(.47,dt);
        p.vx=(p.vx+(head.x-p.x)*spring)*drag;
        p.vy=(p.vy+(head.y-p.y)*spring)*drag;
        p.x+=p.vx*dt;p.y+=p.vy*dt;
        head=p;
      }
      const speed=Math.min(1,Math.hypot(chain[0].vx,chain[0].vy)/14);
      c.lineCap="round";
      c.strokeStyle=color;
      for(let strand=-2;strand<=2;strand++){
        let from:Point|undefined;
        for(let i=0;i<chain.length;i++){
          const p=chain[i],q=i/chain.length;
          const curl=(strand*3.2+5*Math.sin(q*7+strand+now*.006))*Math.sin(q*Math.PI)*fade;
          const len=Math.max(1,Math.hypot(p.vx,p.vy));
          const x=p.x-curl*p.vy/len,y=p.y+curl*p.vx/len;
          if(from){
            c.globalAlpha=fade*(1-q)*(strand===0?.84:.43);
            c.lineWidth=(strand===0?2.7+speed*2:.98)*(1-q)+.15;
            c.beginPath();c.moveTo(from.x,from.y);c.lineTo(x,y);c.stroke();
          }
          from=point(x,y);
        }
      }
      if(speed>.45&&now-lastDrop>38){
        const p=chain[5];
        const d=point(p.x,p.y);
        d.vx=1.4*Math.cos(now);d.vy=1.4*Math.sin(now)-.35;
        drops.push({...d,life:1});lastDrop=now;
      }
      c.fillStyle=color;
      for(let i=drops.length-1;i>=0;i--){
        const d=drops[i];
        d.life-=dt*.035;
        if(d.life<=0){drops.splice(i,1);continue}
        d.x+=d.vx*dt;d.y+=d.vy*dt;
        c.globalAlpha=d.life*.76;
        c.beginPath();c.arc(d.x,d.y,2*d.life,0,Math.PI*2);c.fill();
      }
      frame=requestAnimationFrame(paint);
    }
    function move(event:PointerEvent){
      if(event.pointerType!=="mouse")return;
      lastMove=performance.now();
      aim.x=event.clientX;aim.y=event.clientY;
      if(!frame){
        for(const p of chain)Object.assign(p,aim);
        previous=lastMove;
        frame=requestAnimationFrame(paint);
      }
    }
    resize();
    window.addEventListener("resize",resize);
    window.addEventListener("pointermove",move,{passive:true});
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove",move);
      window.removeEventListener("resize",resize);
      ctx.clearRect(0,0,innerWidth,innerHeight);
    };
  },[paused,theme,accent]);
  return <canvas ref={canvas} aria-hidden className="ink-trail"/>;
}
