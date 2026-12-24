export function Underline(){
  return <svg aria-hidden className="streak" viewBox="0 0 400 26" preserveAspectRatio="none">
    <path d="M4 19Q109 2 269 6T394 16C264 5 138 9 46 20Q112 11 272 16" fill="none" stroke="currentColor" strokeWidth="3.3" strokeLinecap="round"/>
  </svg>;
}

// Keep a hand-inked silhouette even on browsers without WebGL.
export function Poster(){
  return <svg className="poster" viewBox="-200 -200 400 400">
    <g transform="rotate(-12)" stroke="#14160d" strokeWidth="5" strokeLinecap="round">
      <path d="M-105 8C-132-131 104-121 112-10Q120 84-37 76L-85 110L-67 58Q-101 37-105 8Z" fill="var(--site-accent)"/>
      <path d="M-31-32v22m67-25-3 24M-42 12Q-2 68 53 9" fill="none" strokeWidth="10"/>
    </g>
  </svg>;
}

export function Doodles({paused}:{paused:boolean}){
  return <svg className="doodles" viewBox="-200 -200 400 400" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.1" data-paused={paused}>
    <g className="trails" transform="rotate(-24)" strokeWidth=".75">
      <ellipse rx="181" ry="83" opacity=".53" strokeDasharray="6 5"/>
      <path d="M-169-33C-125-109 99-96 158-42M176 15C147 82 20 100-89 73" opacity=".48"/>
    </g>
    <g className="doodle-pop">
      <path d="M-116-64Q-126-70-139-72M-112-75Q-119-86-128-92M-100-85l-5-16M112 58l16 8m-22 2 8 12"/>
      <path d="M-57-148c8-8 21-10 21-3s-7 3-3-5 13-7 18-6M146 27q14 5 18-6t-7-3q-2 9 14 6"/>
    </g>
    <g stroke="var(--a)" className="blink-star">
      <path d="M-92-132q-1 22 18 21-17 0-19 21 0-19-18-20 18-2 19-22ZM97 87q1 15 16 15-14 2-14 19-3-17-18-17 16-4 16-17Z"/>
      <path d="m-162-19 12 10m-1-12-10 15m188 146 14 12m-1-14-11 16M130-121l6-12m-10 3 14 5"/>
    </g>
    <g strokeWidth="3">
      <path d="M-141 15h.5M62-155h.5m84 126h.5M-19 122h.5m-77 10h.5"/>
    </g>
  </svg>
}
