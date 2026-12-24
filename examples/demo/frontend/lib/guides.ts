export type Guide={slug:string;title:string;body:string};
export type Section={href:string;guide:string;heading:string;text:string};

// Heading ids and deep links must come from the same function.
export function anchor(text:string){
  return text.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu,"").trim().replaceAll(" ","-");
}

const skipped=new Set(["Contents","Related guides"]);

export function sections(guides:Guide[]):Section[]{
  return guides.flatMap(({slug,title,body})=>{
    // Fenced code can hold lines that look like headings.
    const parts=body.replace(/```[^]*?```/g,"").split(/^(?=#{2,3} )/m);
    return parts.flatMap((part,i)=>{
      const line=part.split("\n",1)[0];
      const heading=i===0?title:line.replace(/^#+ /,"");
      if(skipped.has(heading))return [];
      return [{
        href:"/docs/"+slug+(i===0?"":"#"+anchor(heading)),
        guide:title,heading:heading.replaceAll("`",""),
        text:part.slice(line.length).trim(),
      }];
    });
  });
}

const filler=new Set("a an and are at be can change do does for from get how i in into is it me my of on or our please should that the this to use using want we what when where which who why will with you your".split(" "));
// Everyday words that the guides call something else.
const alias:Record<string,string>={
  dark:"theme",light:"theme",color:"theme",colour:"theme",colors:"theme",colours:"theme",
  upload:"attachment",file:"attachment",files:"attachment",history:"session",dictation:"voice",
  confirm:"approval",permission:"approval",secret:"mask",secrets:"mask",redact:"mask",
  install:"start",setup:"start",error:"troubleshooting",broken:"troubleshooting",
};
const words=(text:string)=>text.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
// Index createAGUIAdapter and rateLimit by their parts as well as the full name.
const indexed=(text:string)=>[...words(text),...words((text.match(/[a-z]+(?:[A-Z]+[a-z]*)+/g)??[]).join(" ").replace(/([a-z])([A-Z])/g,"$1 $2"))];
const stem=(word:string)=>word.length<4?word:word.replace(/(ations?|ings?|als?|ed|es|s|e)$/,"");

// Exact stems match first. A prefix keeps results useful while someone is still typing.
function hits(tokens:string[],term:string){
  const roots=[stem(term),alias[term]&&stem(alias[term])];
  return tokens.filter(word=>roots.includes(stem(word))||(term.length>2&&word.startsWith(term))).length;
}

export function findSections(all:Section[],query:string,limit=4):Section[]{
  const terms=[...new Set(words(query))].filter(word=>!filler.has(word));
  if(!terms.length)return [];
  const counts=all.map(section=>{
    const heading=indexed(section.heading),guide=indexed(section.guide),text=indexed(section.text);
    return terms.map(term=>({heading:hits(heading,term),guide:hits(guide,term),text:hits(text,term)}));
  });
  const rarity=terms.map((_,i)=>{
    const found=counts.filter(row=>row[i].heading||row[i].guide||row[i].text).length;
    return Math.log(1+all.length/(1+found));
  });
  const ranked=all.map((section,s)=>{
    let score=0,covered=0;
    counts[s].forEach((count,i)=>{
      const value=(count.heading?8:0)+(count.guide?3:0)+Math.min(3,count.text);
      if(value)covered++;
      score+=value*rarity[i];
    });
    // Most questions are about the library, not about running this demo.
    const weight=section.href.startsWith("/docs/demo-setup")?.4:1;
    return {section,covered,score:score*weight*(covered/terms.length)**2};
  }).filter(result=>result.covered*2>=terms.length&&result.score>0)
    .sort((a,b)=>b.score-a.score);
  // A short list of good answers beats a padded one.
  return ranked.filter(result=>result.score>ranked[0].score*.3).slice(0,limit).map(result=>result.section);
}
