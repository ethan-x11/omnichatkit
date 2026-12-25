import {readFileSync} from "node:fs";
import type {Page} from "@playwright/test";
import {guideList} from "../lib/guide-source";

// Copies for the tests, so they need no network and no change on GitHub can break them.
const text=(slug:string)=>readFileSync(`tests/fixtures/guides/${slug}.md`,"utf8").replaceAll("\r","");
export const guides=guideList.map(guide=>({...guide,body:text(guide.slug)}));

export const source=/^https:\/\/raw\.githubusercontent\.com\/ethan-x11\/omnichatkit\/main\/(?:docs\/guides\/([\w-]+)|examples\/demo\/README)\.md$/;
export const slugOf=(url:string)=>url.match(source)?.[1]??"demo-setup";

/** Answers for GitHub. Call it after any broader page.route. */
export function serveGuides(page:Page){
  return page.route(source,route=>route.fulfill({
    contentType:"text/plain; charset=utf-8",headers:{"access-control-allow-origin":"*"},body:text(slugOf(route.request().url())),
  }));
}
