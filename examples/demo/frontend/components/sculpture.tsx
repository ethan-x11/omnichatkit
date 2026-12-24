"use client";
import {Canvas,useFrame} from "@react-three/fiber";
import {useMemo,useRef,useState,useEffect} from "react";
import * as THREE from "three";
import {useAccent,useTheme} from "./shell";

const ink="#10110d",paper="#fff9e7";
type Point=[number,number,number?];

// A tubular pen stroke remains legible as the object turns away from the camera.
function Stroke({points,color=ink,width=.014,closed=false}:{points:Point[];color?:string;width?:number;closed?:boolean}){
  const curve=useMemo(()=>new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z??0)),closed),[points,closed]);
  return <mesh><tubeGeometry args={[curve,Math.max(22,points.length*2),width,6,closed]}/><meshBasicMaterial color={color}/></mesh>
}

function bubble(){
  const path=new THREE.Shape();
  path.moveTo(-.69,-.58);
  path.bezierCurveTo(-1.49,-.12,-1.11,.87,-.1,.9);
  path.bezierCurveTo(1.31,.96,1.63,-.43,.44,-.73);
  path.quadraticCurveTo(.11,-.82,-.31,-.76);
  path.quadraticCurveTo(-.57,-.99,-.96,-1.01);
  path.quadraticCurveTo(-.69,-.82,-.69,-.58);
  return path;
}
function Face({light}:{light:boolean}){
  const accent=useAccent();
  const shape=useMemo(()=>bubble(),[]);
  const rim=useMemo(()=>shape.getSpacedPoints(160).slice(0,-1).map(({x,y},i):Point=>[x+.004*Math.sin(i*1.4),y+.004*Math.cos(2*i)]),[shape]);
  const eyes=useRef<THREE.Group>(null);
  const time=useRef(0);
  useFrame((_,delta)=>{
    time.current+=Math.min(delta,.05);
    if(eyes.current)eyes.current.scale.y=1-.95*Math.pow(Math.max(0,Math.cos(time.current*1.52+1.3)),110);
  });
  return <>
    <mesh><extrudeGeometry args={[shape,{depth:.28,bevelSize:.025,bevelThickness:.025,bevelSegments:5,curveSegments:48}]}/>
      <meshBasicMaterial attach="material-0" color={accent.bright} toneMapped={false}/>
      <meshStandardMaterial attach="material-1" color={accent.deep} roughness={.85}/>
    </mesh>
    <group position-z={-.02} scale={1.037}><Stroke points={rim} closed color={light?ink:paper} width={.011}/></group>
    {rim.filter((_,i)=>i%2===0).map(([x,y],i)=>{
      const [a,b]=rim[(i*2+2)%rim.length];
      return <Stroke key={i} width={.007} color={ink} points={[[x*1.04,y*1.04,.01],[a*1.04,b*1.04,.29]]}/>
    })}
    <group position-z={.31}>
      <Stroke points={rim} closed width={.019}/>
      <group scale={.971}><Stroke points={rim} closed width={.004}/></group>
      <Stroke width={.016} color={paper} points={[[-.91,.21],[-.79,.41],[-.59,.58],[-.36,.68]]}/>
      <Stroke width={.014} color={paper} points={[[-.29,.695],[-.22,.708]]}/>
      <group ref={eyes} position={[0,.17,.03]}>
        {[-.315,.33].map(x=><group key={x} position-x={x} rotation-z={-.12}>
          <mesh scale={[.083,.185,.025]}><sphereGeometry args={[1,32,18]}/><meshBasicMaterial color={ink}/></mesh>
          <mesh position={[.018,.08,.026]}><circleGeometry args={[.022,16]}/><meshBasicMaterial color={paper}/></mesh>
        </group>)}
      </group>
      <Stroke width={.033} points={[[-.4,-.09],[-.29,-.26],[-.11,-.35],[.09,-.36],[.29,-.28],[.44,-.08]]}/>
      <Stroke width={.019} points={[[-.46,-.14],[-.41,-.08],[-.36,-.065]]}/>
      <Stroke width={.018} points={[[.37,-.055],[.43,-.075],[.49,-.135]]}/>
      {[-.62,-.56,-.5,.55,.61,.67].map(x=><Stroke key={x} width={.009} points={[[x,-.09],[x+.053,-.002]]}/>)}
    </group>
  </>;
}
function Satellite({kind,light}:{kind:number;light:boolean}){
  const color=light?ink:paper;
  const accent=useAccent();
  const fill=light?accent.deep:accent.bright;
  if(kind===0)return <group rotation-z={-.32}>
    <Stroke color={color} points={[[-.22,.09],[.2,.2],[.07,-.18],[-.02,-.019],[-.22,.09]]}/>
    <Stroke color={color} points={[[.19,.19],[-.02,-.019],[-.075,-.17],[.016,-.091]]}/>
    <Stroke width={.008} color={color} points={[[-.23,-.06],[-.32,-.13],[-.5,-.16]]}/>
  </group>;
  if(kind===1)return <group rotation-z={.15}>
    <Stroke color={color} points={[[-.19,-.11],[-.231,.07],[-.16,.145],[.18,.13],[.23,.04],[.19,-.12],[.068,-.14],[-.045,-.235],[-.062,-.131],[-.19,-.11]]}/>
    {[-.1,0,.1].map(x=><mesh key={x} position-x={x}><sphereGeometry args={[.022]}/><meshBasicMaterial color={fill}/></mesh>)}
  </group>;
  return <group rotation-z={.2}>
    <Stroke points={[[-.087,.08],[-.18,0],[-.093,-.09]]} color={fill}/>
    <Stroke points={[[.087,.08],[.18,0],[.093,-.09]]} color={fill}/>
    <Stroke points={[[-.055,-.13],[.042,.14]]} color={fill}/>
  </group>;
}

function Scene({light}:{light:boolean}){
  const face=useRef<THREE.Group>(null);
  const orbit=useRef<THREE.Group>(null);
  const clock=useRef(0);
  const aim=useRef(new THREE.Vector2());
  const smoothed=useRef(new THREE.Vector2());
  useEffect(()=>{
    const move=(e:PointerEvent)=>{
      if(e.pointerType==="mouse")aim.current.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight);
    };
    const center=()=>aim.current.set(0,0);
    window.addEventListener("pointermove",move,{passive:true});
    document.documentElement.addEventListener("pointerleave",center);
    return ()=>{
      window.removeEventListener("pointermove",move);
      document.documentElement.removeEventListener("pointerleave",center);
    };
  },[]);
  useFrame((_,dt)=>{
    const pointer=smoothed.current.lerp(aim.current,1-Math.exp(-6*dt));
    const t=clock.current+=Math.min(dt,.05);
    const progress=Math.min(window.scrollY/window.innerHeight,1);
    const group=face.current!;
    group.position.x=pointer.x*.12;
    group.position.y=Math.sin(t*1.27)*.07+pointer.y*.10;
    group.rotation.y=THREE.MathUtils.damp(group.rotation.y,.27+.21*Math.sin(.75*t)+pointer.x*.48+progress*1.3,6,dt);
    group.rotation.x=THREE.MathUtils.damp(group.rotation.x,-.17+.1*Math.cos(t*.8)-pointer.y*.38,6,dt);
    group.rotation.z=.2+.065*Math.sin(t*1.7)-progress*.4;
    group.scale.setScalar(.98+.025*Math.sin(t*1.3));
    orbit.current!.children.forEach((satellite,i)=>{
      const phi=t*.17+.23+pointer.x*.28+pointer.y*.16+i*2*Math.PI/3;
      const x=1.67*Math.cos(phi),y=1.18*Math.sin(phi);
      satellite.position.set(x*.913-y*.407,x*.407+y*.913,-.86*Math.sin(phi));
      satellite.rotation.z=.22*Math.sin(1.3*t+i);
    });
  });
  return <>
    <ambientLight intensity={1.55}/><directionalLight intensity={2} position={[2,5,5]}/>
    <group ref={face}><Face light={light}/></group>
    <group ref={orbit}>{[0,1,2].map(i=><group key={i}><Satellite kind={i} light={light}/></group>)}</group>
  </>
}
export default function Sculpture({paused}:{paused:boolean}){
  const host=useRef<HTMLDivElement>(null);
  const [visible,set]=useState(false);
  const [ready,show]=useState(false);
  const light=useTheme()==="light";
  useEffect(()=>{
    const context=document.createElement("canvas").getContext("webgl2");
    if(!context)return;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    const observer=new IntersectionObserver(([entry])=>{set(entry.isIntersecting);show(true)});
    observer.observe(host.current!);
    return ()=>observer.disconnect();
  },[]);
  return <div className="sculpture" ref={host}>
    {ready && <Canvas dpr={[1,1.75]} camera={{position:[0,0,7.4],fov:31.6}} gl={{alpha:true,antialias:true}}
      frameloop={visible&&!paused?"always":"demand"}><Scene light={light}/></Canvas>}
  </div>;
}
