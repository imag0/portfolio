import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NereusPage } from "@/site/NereusPage";
import { isLocale } from "@/site/i18n";
import { pageMetadata } from "@/site/metadata";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return isLocale(lang) ? pageMetadata(lang, "nereus") : {};
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return <NereusPage locale={lang} />;
}
