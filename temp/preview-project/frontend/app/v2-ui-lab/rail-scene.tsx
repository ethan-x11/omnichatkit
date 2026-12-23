import { useId } from "react";
import type { Theme } from "omnichatkit/ui";

const scenes = {
  light: {
    sky: "#7fc5f3", horizon: "#fee9ce", sun: "#fff5c7", peak: "#f9fdff", rock: "#78a3d0",
    ridge: "#537eb0", far: "#88b9ce", near: "#4e8d95", trees: "#215d69", bank: "#103e50",
    leaf: "#ee9baa", flower: "#ffced3", train: "#ffffff", glass: "#264a74",
  },
  dark: {
    sky: "#484690", horizon: "#ffa480", sun: "#ffe0a2", peak: "#ffceb9", rock: "#77639b",
    ridge: "#514e86", far: "#8d668d", near: "#514d80", trees: "#31355d", bank: "#1a244b",
    leaf: "#b75678", flower: "#ff9894", train: "#ffeadd", glass: "#303457",
  },
  "high-contrast": {
    sky: "#051638", horizon: "#28739c", sun: "#e0fbff", peak: "#c4ecff", rock: "#38618e",
    ridge: "#113261", far: "#184778", near: "#122c58", trees: "#081a3c", bank: "#02091b",
    leaf: "#1c3861", flower: "#4580a4", train: "#c7e6ff", glass: "#ffcf78",
  },
};

export function RailScene({ theme }: { theme: Theme }) {
  const id = useId();
  const c = scenes[theme];
  return (
    <svg viewBox="0 0 420 150" aria-hidden="true" width="100%" style={{ display: "block" }}>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={c.sky} /><stop offset=".67" stopColor={c.horizon} />
        </linearGradient>
        <g id={id + "-pine"} fill={c.trees}>
          <path d="M0 0l-5 14h2l-5 10h3l-5 11h20L5 24h3L3 14h2Z" />
        </g>
        <g id={id + "-sprig"}>
          <path fill={c.leaf} d="M-24 6q-5-7 4-10-3-11 9-9 7-10 16-1 12-3 13 6 14 8 1 14-9 8-20 2-14 6-23-2" />
          <g fill={c.flower}>
            <circle cx="-17" cy="-8" r="6" /><circle cx="-9" cy="-12" r="8" />
            <circle cx="0" cy="-14" r="9" /><circle cx="10" cy="-10" r="7" />
            <circle cx="18" cy="-7" r="5" /><circle cx="5" cy="-5" r="4" />
          </g>
        </g>
      </defs>
      <path fill={`url(#${id})`} d="M0 0h420v150H0z" />
      <circle cx="305" cy="47" r="23" fill={c.sun} />
      {theme !== "light" && Array.from({ length: 30 }, (_, i) => (
        <circle key={i} cx={(i * 79) % 420} cy={4 + i * 41 % 53} r={i % 3 === 0 ? 1.1 : 0.6} fill={c.sun} />
      ))}
      <path fill={c.peak} opacity=".55" d="M34 43h126l-27-3h-15q-12-12-26-4-15-4-23 2zm224 17h131l-18-3h-10q-16-9-30-1h-42zM128 20h72l-21-2h-34z" />
      <path fill={c.rock} d="M55 102q93-31 136-72l10 1 9-1q54 49 133 72Z" />
      <path fill={c.ridge} d="M202 31h8q54 48 133 71H142l44-34-17 22 31-33-5 13 14-19-17 10z" />
      <path fill={c.peak} d="M142 64q28-14 49-34l10 1 9-1q23 21 49 34l-35-13 7 10-17-15 2 9-9-10-14 18 6-16-23 20 12-18-22 13 7-9z" />
      <path fill={c.far} d="M0 46l31 16 16-3 28 7 24-2 48 13 20-2 38 11 19-8 21 1 38-13 33 7 47-13 57 12v57H0Z" />
      <path fill={c.near} d="M0 68q44-6 92 14l40-3 82 21 54-15 31 4 48-16 73-24v80H0z" />
      {[5, 17, 31, 52, 63, 75, 90, 118, 285, 306, 317, 345, 357, 376, 390, 405, 419].map((x, i) => (
        <use key={x} href={`#${id}-pine`} transform={`translate(${x} ${74 + (i * 17) % 19})`} />
      ))}
      <path fill={c.trees} d="M0 91l129 4 102 9 144-13 45 3v44H0z" />
      <path stroke={c.ridge} strokeWidth="8" d="M0 124h420m-349 0v26m133-26v26m133-26v26" />
      <path fill={c.train} d="M0 95h281c14 0 24 3 37 9l36 10q16 6-7 6H0z" />
      <path fill="#3165a4" d="M0 110h312l38 5H0z" />
      <path fill={c.glass} d="M284 97q13-1 35 8h-15z" />
      {Array.from({ length: 22 }, (_, i) => (
        <rect key={i} x={5 + i * 12.5} y="101" width="8" height="6" rx="1.8" fill={c.glass} />
      ))}
      <path stroke={c.ridge} d="M87 96v23m4-23v23m93-23v23m4-23v23" />
      <path fill={c.bank} d="M0 112l44 9 32 15 51-1 33 10 57-6 40 7 19-8 34 1 66-20 44-17v48H0z" />
      <path fill="none" stroke={c.bank} strokeWidth="5" d="M-3 101Q14 33 76 17M21 52l42-3m-42 4L19 5M416 144q-27-43-60-41" />
      {[[1,15], [35,14], [75,13], [107,0], [10,42], [52,43], [6,67], [408,84], [375,99], [409,112]].map(([x,y], i) => (
        <use key={i} href={`#${id}-sprig`} transform={`translate(${x} ${y}) scale(${i % 2 ? 1.18 : 1})`} />
      ))}
    </svg>
  );
}
