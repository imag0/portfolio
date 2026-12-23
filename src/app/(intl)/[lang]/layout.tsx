import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SiteShell } from "@/site/SiteShell";
import { isLocale, translated } from "@/site/i18n";

export { viewport } from "@/site/metadata";

export const dynamicParams = false;

export function generateStaticParams() {
  return translated.map((lang) => ({ lang }));
}

export default async function TranslatedLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return <SiteShell locale={lang}>{children}</SiteShell>;
}
