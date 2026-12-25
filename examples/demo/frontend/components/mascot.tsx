import {useId} from "react";

// The same outline as the hero sculpture, drawn at 100 units to one of its own.
const outline="M-69 58C-149 12-111-87-10-90C131-96 163 43 44 73Q11 82-31 76Q-57 99-96 101Q-69 82-69 58Z";
const depth=[7,6,5,4,3,2,1];
const slice=(i:number)=>({transform:`translate(calc(var(--turn-x)*${i}px),calc(var(--turn-y)*${i}px))`});

// Finger strokes for each glove, from the wrist outwards. The thumb comes first.
const gloves={
  rest:"M12-8L17-23M24-8L35-8M26 1L37 2M23 10L32 12",
  open:"M8-8L-1-28M20-10L40-27M26-1L53-5M22 9L45 18",
  point:"M12-8L12-24M22-7L58-9M26 3L34 4M22 11L30 13",
  thumb:"M12-6L9-36M24-7L34-7M26 2L36 2M23 11L32 12",
};
const sheet="M-80 48Q-38 42 0 56 38 42 80 48V112Q38 106 0 120-38 106-80 112Z",grip="M88 71L70 70M88 83L69 83M88 95L71 96";
const writing="M-62 63q22-2 44 4M-62 79q22-2 44 4M-62 95q15-1 28 2M18 67q22-6 44-4M18 83q22-6 44-4M18 99q14-4 27-4";
// Two hills, and a trail to a cross. His thumbs cover the outer edges.
const places="M-52 80l11-17 9 13 6-8 8 12M-50 98l7-1M-32 98l7 2M-14 101l3 0M13 97l7-3M29 89l5-5M31 61l13 13m1-14L30 75";
const palm="M10 1H20",cuff="M-8-10V11";

// Drawn reaching right from the middle of the body. The left hand is the same drawing, mirrored.
function Hand({side}:{side:"left"|"right"}){
  return <g className="mascot-arm" data-side={side} data-hand="rest"><g>
    <path className="mascot-sleeve" d="M40 0Q100 13 140 0"/>
    <g transform="translate(148) scale(1.12)">{Object.entries(gloves).map(([shape,fingers])=><g key={shape} className={"glove glove-"+shape}>
      {/* A wide ink stroke under a narrower white one gives the fingers a single shared outline. */}
      <g stroke="#10110d"><path d={palm} strokeWidth="38"/><path d={fingers} strokeWidth="21.5"/><path d={cuff} strokeWidth="17"/></g>
      <g stroke="#fffdf4"><path d={palm} strokeWidth="29"/><path d={fingers} strokeWidth="13.5"/><path d={cuff} strokeWidth="8.5"/></g>
    </g>)}</g>
  </g></g>;
}

// Poses are chosen in CSS from the data-mood attribute on the companion.
export function Mascot({map=false}:{map?:boolean}){
  const hatch=useId();
  return <svg className="mascot" aria-hidden viewBox="-150 -140 300 280" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <pattern id={hatch} width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
        <path d="M0 0V13" stroke="#10110d" strokeWidth="6"/>
      </pattern>
    </defs>
    <Hand side="left"/><Hand side="right"/>
    <g transform="rotate(-11.5)">
      <g className="mascot-rim"><path d={outline} style={slice(7)}/><path d={outline}/></g>
      <g fill="var(--site-accent-deep)" stroke="#10110d" strokeWidth="3">
        {depth.map(i=><path key={i} d={outline} style={slice(i)} stroke={i===7?undefined:"none"}/>)}
        <path d={outline} style={slice(5)} fill={`url(#${hatch})`} stroke="none"/>
      </g>
      <path d={outline} fill="var(--site-accent)" stroke="#10110d" strokeWidth="8"/>
      <path d={outline} stroke="#10110d" strokeWidth="1.6" transform="scale(.94)"/>
      <path stroke="#fff9e7" strokeWidth="7" d="M-91-18Q-80-55-39-69M-28-73l8-2"/>
      <g className="mascot-face" stroke="#10110d">
        <g className="mascot-glasses" strokeWidth="6"><circle cx="-31" cy="-14" r="26" fill="#fffdf4"/><circle cx="35" cy="-14" r="26" fill="#fffdf4"/>
          <path d="M-5-19q7-6 14 0M-57-18L-92-28M61-18L98-26"/></g>
        <g className="mascot-eyes" fill="#10110d" stroke="none">
          <g transform="rotate(-7 -31 -17)"><ellipse cx="-31" cy="-17" rx="10" ry="20"/><circle cx="-28" cy="-26" r="4" fill="#fff9e7"/></g>
          <g className="mascot-right-eye" transform="rotate(-7 33 -17)"><ellipse cx="33" cy="-17" rx="10" ry="20"/><circle cx="36" cy="-26" r="4" fill="#fff9e7"/></g>
        </g>
        <path className="mascot-shut" strokeWidth="8" d="M-45-14q14 12 28 0"/>
        <path className="mascot-shut mascot-wink" strokeWidth="8" d="M19-14q14 12 28 0"/>
        <path className="mascot-joy" strokeWidth="8" d="M-46-8q14-24 29 0M18-8q14-24 29 0"/>
        <path className="mascot-dizzy" strokeWidth="6" d="M-41-26l20 20m0-20-20 20M23-26l20 20m0-20-20 20"/>
        <path className="mascot-smile" strokeWidth="9" d="M-40 9Q-27 35 6 36 35 35 44 8M-47 14q5-7 12-8M36 5q8 1 14 8"/>
        <path className="mascot-laugh" strokeWidth="7" fill="#10110d" d="M-39 12Q2 20 43 10 38 47 5 47-31 46-39 12Z"/>
        <path className="mascot-hum" strokeWidth="8" d="M-20 28q11-8 21 0t21-2"/>
        <circle className="mascot-snore" strokeWidth="7" cx="3" cy="27" r="7"/>
        <ellipse className="mascot-yawn" fill="#10110d" strokeWidth="6" cx="3" cy="28" rx="12" ry="15"/>
        <path strokeWidth="4" d="M-69 11l6-12M-58 11l6-12M57 11l6-12M68 11l6-12"/>
        <g className="mascot-shades">
          <path fill="#10110d" strokeWidth="6" d="M-62-36Q-34-42-7-36-4-8-20-2-40 4-54-6-62-16-62-36ZM11-36Q38-42 65-36 65-16 57-6 43 4 23-2 7-8 11-36Z"/>
          <path strokeWidth="7" d="M-8-31Q2-37 12-31M-61-32L-92-40M64-32L98-38"/>
          <path stroke="#fff9e7" strokeWidth="5" d="M-50-28l-3 11M-39-29l-5 17M24-28l-3 11M35-29l-5 17"/>
        </g>
      </g>
      <g className="mascot-cap" stroke="#10110d">
        <path className="mascot-edge" d="M-62-76Q-52-158 26-153 100-148 122-98 88-126 54-92Z"/>
        <path fill="var(--site-accent-deep)" strokeWidth="7" d="M-62-76Q-52-158 26-153 100-148 122-98 88-126 54-92Z"/>
        <path stroke="#fff9e7" strokeWidth="6" d="M-34-122Q-16-104-12-92M4-148Q26-122 26-100M50-150Q66-134 66-114"/>
        <path strokeWidth="29" d="M-64-72Q-6-106 57-88"/><path stroke="#fffdf4" strokeWidth="20" d="M-64-72Q-6-106 57-88"/>
        <circle cx="124" cy="-90" r="14" fill="#fffdf4" strokeWidth="6"/>
      </g>
    </g>
    <g className="mascot-book">
      <path className="mascot-sleeve" d="M-116 24Q-140 68-92 84M112 12Q142 56 94 78"/>
      <g transform="rotate(-4 0 84)">
        <path className="mascot-edge" d={sheet}/>
        <path d={sheet} fill="#fffdf4" stroke="#10110d" strokeWidth="7"/>
        <path stroke="var(--site-accent-deep)" strokeWidth="6" d={map?places:writing}/>
        <path className="mascot-leaf" fill="#fffdf4" stroke="#10110d" strokeWidth="6" d="M0 56Q38 42 76 48V110Q38 104 0 118Z"/>
        <path stroke="#10110d" strokeWidth="5" d="M0 58V116"/>
        {[1,-1].map(side=><g key={side} transform={`scale(${side} 1)`}>
          <g stroke="#10110d"><path strokeWidth="31" d="M92 78V90"/><path strokeWidth="19" d={grip}/></g>
          <g stroke="#fffdf4"><path strokeWidth="22" d="M92 78V90"/><path strokeWidth="10.5" d={grip}/></g>
        </g>)}
      </g>
    </g>
    <g className="mascot-sun"><circle cx="118" cy="-112" r="13"/><path strokeWidth="7" d="M118-138v-9M118-86v7M144-112h9M92-112h-7M136-130l7-7M100-94l-5 5M136-94l6 6M100-130l-6-6"/></g>
    <path className="mascot-moon" d="M-112-134Q-146-126-140-94-131-66-98-76-124-88-124-108-124-124-112-134Z"/>
    <path className="mascot-moon" strokeWidth="6" d="M-154-150q1 9 9 9-8 1-9 10-1-9-9-10 8 0 9-9Z"/>
    <g className="mascot-dots">{[0,1,2].map(i=><circle key={i} cx={62+i*25} cy={-108-i*7} r="8"/>)}</g>
    <path className="mascot-sparks" strokeWidth="7" d="M-122-92q2 17 17 17-16 1-17 18-1-17-17-17 16-2 17-18ZM121-104q1 13 13 13-12 1-13 14-1-13-13-13 12-2 13-14Z"/>
    <g className="mascot-zeds" strokeWidth="7"><path d="M80-112h19l-19 20h19"/><path d="M114-138h14l-14 15h14"/></g>
    <g className="mascot-stars" strokeWidth="6"><path d="M-58-116l12 10m0-12-10 14M4-130l12 10m1-12-14 13M68-116l11 10m1-12-12 14"/></g>
  </svg>;
}
