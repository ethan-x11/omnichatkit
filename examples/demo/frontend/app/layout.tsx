import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/caveat";
import "@fontsource-variable/geist-mono";
import "./globals.css";
import "omnichatkit/styles.css";
import { Shell } from "@/components/shell";
import { palette } from "@/lib/palette";

export const metadata: Metadata = {
  title: {default:"OmniChatKit — Chat interfaces for AI agents", template:"%s · OmniChatKit"},
  description:"Explore React chat components, streaming tools, and interactive A2UI 1.0 interfaces.",
  icons: {icon:"/mark.svg"}
};

// Run once per document before paint, outside React's render and effect lifecycles.
const appearance = `(() => {
  const root = document.documentElement;
  if (root.dataset.accent) return;
  const colors = ${JSON.stringify(palette)};
  let index = 0;
  try {
    const current = sessionStorage.getItem("omni-accent");
    index = Math.max(0, colors.findIndex(color => color.name === current));
    if (performance.getEntriesByType("navigation")[0]?.type === "reload") {
      index = (index + 1) % colors.length;
    }
    sessionStorage.setItem("omni-accent", colors[index].name);
  } catch {
    console.warn("Tab storage unavailable. Using the default accent.");
    index = 0;
  }
  const color = colors[index];
  root.dataset.accent = color.name;
  root.style.setProperty("--site-accent", color.bright);
  root.style.setProperty("--site-accent-deep", color.deep);
  try {
    if (localStorage.getItem("omni-theme") === "light") root.dataset.theme = "light";
  } catch {
    console.warn("Saved theme unavailable. Using dark mode.");
  }
})();`;

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:appearance}}/></head>
    <body><Shell>{children}</Shell></body>
  </html>;
}
