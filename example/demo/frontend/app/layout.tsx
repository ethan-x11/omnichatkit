import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/caveat";
import "@fontsource-variable/geist-mono";
import "./globals.css";
import "omnichatkit/styles.css";
import { Shell } from "@/components/shell";

export const metadata: Metadata = {
  title: {default:"OmniChatKit — Chat interfaces for AI agents", template:"%s · OmniChatKit"},
  description:"Explore React chat components, streaming tools, and interactive A2UI 1.0 interfaces.",
  icons: {icon:"/mark.svg"}
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body><Shell>{children}</Shell></body></html>;
}
