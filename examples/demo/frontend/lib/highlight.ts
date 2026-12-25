import {createBundledHighlighter,createSingletonShorthands} from "shiki/core";
import {createJavaScriptRegexEngine} from "shiki/engine/javascript";

const shell=()=>import("shiki/langs/shellscript.mjs");
// Each language is downloaded the first time a guide uses it.
const langs={
  tsx:()=>import("shiki/langs/tsx.mjs"),ts:()=>import("shiki/langs/typescript.mjs"),
  js:()=>import("shiki/langs/javascript.mjs"),json:()=>import("shiki/langs/json.mjs"),
  css:()=>import("shiki/langs/css.mjs"),html:()=>import("shiki/langs/html.mjs"),
  python:()=>import("shiki/langs/python.mjs"),bash:shell,sh:shell,shell,
};
const {codeToHtml}=createSingletonShorthands(createBundledHighlighter({
  langs,themes:{"github-dark":()=>import("shiki/themes/github-dark.mjs")},engine:()=>createJavaScriptRegexEngine(),
}));

export function highlight(code:string,lang:string){
  return codeToHtml(code,{lang:lang in langs?lang as keyof typeof langs:"text",theme:"github-dark"});
}
