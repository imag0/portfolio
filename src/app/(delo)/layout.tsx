import type { Metadata, Viewport } from "next";
import { Golos_Text, Sofia_Sans_Extra_Condensed } from "next/font/google";
import type { ReactNode } from "react";
import "./delo.css";

const text = Golos_Text({ variable: "--font-golos", subsets: ["cyrillic", "latin"] });
const display = Sofia_Sans_Extra_Condensed({ variable: "--font-sofia", subsets: ["cyrillic", "latin"], weight: ["800", "900"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://echlon.dev"),
  title: "Семейное дело",
  description: "Настольная игра на планшете и телефонах: районы, дань, разборки и чистые деньги.",
  robots: { index: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
  colorScheme: "only light",
};

export default function DeloLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={`${text.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
