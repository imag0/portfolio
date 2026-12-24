import type { ReactNode } from "react";
import { SiteShell } from "@/site/SiteShell";

export { viewport } from "@/site/metadata";

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <SiteShell locale="en">{children}</SiteShell>;
}
