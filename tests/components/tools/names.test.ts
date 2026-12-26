import { expect, test } from "vitest";
import { formatDuration, readableName, toolIcon } from "../../../src/components/tools/names";

test.each([
  ["get_weather_data", "Get weather data"],
  ["searchConnectors", "Search connectors"],
  ["SearchConnectors", "Search connectors"],
  ["search-connectors", "Search connectors"],
  ["agent_router", "Agent router"],
  ["getURLStatus", "Get URL status"],
  ["get_URL_status", "Get URL status"],
  ["createA2UISurface", "Create A2UI surface"],
  ["XMLHttpRequest", "XML http request"],
  ["getOAuthToken", "Get OAuth token"],
  ["search_GitHub_issues", "Search GitHub issues"],
  ["GMAIL_SEND_EMAIL", "Gmail send email"],
  ["searchV2", "Search v2"],
  ["search_v1.2", "Search v1.2"],
  ["s3Upload", "S3 upload"],
  ["SQL", "SQL"],
  ["_private_tool_", "Private tool"],
  ["__proto__", "Proto"],
  ["büro_öffnen", "Büro öffnen"],
  ["Find departures", "Find departures"],
  ["Google Drive: search", "Google Drive: search"],
  ["___", "___"],
])("%s reads as %s", (name, title) => {
  expect(readableName(name)).toEqual({ title, source: "" });
});

test.each([
  ["mcp__github__create_issue", "Create issue", "github"],
  ["mcp__claude_ai_Google_Docs__read_doc", "Read doc", "claude ai Google Docs"],
  ["github:create_issue", "Create issue", "github"],
  ["github/create_issue", "Create issue", "github"],
  ["github.createIssue", "Create issue", "github"],
  ["rail:city:fare", "Fare", "rail city"],
  ["mcp__search", "Search", ""],
])("%s keeps where the tool comes from apart", (name, title, source) => {
  expect(readableName(name)).toEqual({ title, source });
});

test("the icon follows the action, and other names share one", () => {
  const other = toolIcon("Agent router");
  for (const names of [["Search connectors", "Find trains", "Web search"], ["Get weather data", "Read doc"],
    ["Create issue", "Update node"], ["Delete file", "Remove row"], ["Send email", "Notify team"]]) {
    const icons = new Set(names.map(toolIcon));
    expect(icons.size, names.join()).toBe(1);
    expect(icons.has(other), names.join()).toBe(false);
  }
  // A word that only starts like an action is something else.
  expect(toolIcon("Setup")).toBe(other);
  expect(toolIcon("Research")).toBe(other);
});

test.each([
  [0, "0 ms"], [4.6, "5 ms"], [340, "340 ms"], [999.4, "999 ms"], [999.6, "1 s"], [4000, "4 s"], [13_450, "13.5 s"],
  [59_940, "59.9 s"], [59_960, "1 min"], [65_000, "1 min 5 s"], [119_700, "2 min"], [4_503_000, "75 min 3 s"],
])("%s milliseconds read as %s", (ms, text) => {
  expect(formatDuration(ms)).toBe(text);
});
