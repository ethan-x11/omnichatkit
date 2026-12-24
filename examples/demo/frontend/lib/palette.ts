// Bright fills stay on ink. Each matching dark shade keeps text legible on paper.
export const palette = [
  {name:"lime",   bright:"#bdff47", deep:"#446514", hue:124},
  {name:"sky",    bright:"#69dcff", deep:"#006485", hue:221},
  {name:"coral",  bright:"#ff8977", deep:"#a43228", hue:30},
  {name:"lilac",  bright:"#c4a4ff", deep:"#6939a0", hue:299},
  {name:"gold",   bright:"#ffcd4a", deep:"#805300", hue:87},
  {name:"mint",   bright:"#50efbd", deep:"#00674d", hue:167},
] as const;

export function accentSeed(hue:number){
  return {accentHue:hue,accentChroma:.145};
}
