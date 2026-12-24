import type { Metadata } from "next";
import { Mark } from "@/site/Mark";
import { SiteShell } from "@/site/SiteShell";
import { dictionaries } from "@/site/content";

export const metadata: Metadata = { title: "Page not found | Echlon", robots: { index: false } };

export default function NotFound() {
  const copy = dictionaries.en.notFound;
  return (
    <SiteShell locale="en">
      <main className="lost">
        <Mark />
        <h1>{copy.title}</h1>
        <p>{copy.text}</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- crosses root layouts */}
        <a className="button light" href="/">{copy.back}</a>
      </main>
    </SiteShell>
  );
}
