import type { Metadata, Viewport } from "next";
import { Golos_Text, Sofia_Sans_Extra_Condensed } from "next/font/google";
import type { ReactNode } from "react";
import "./game.css";

const text = Golos_Text({ variable: "--font-golos", subsets: ["cyrillic", "latin"] });
const display = Sofia_Sans_Extra_Condensed({ variable: "--font-sofia", subsets: ["cyrillic", "latin"], weight: ["800", "900"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://echlon.dev"),
  title: "Бункер",
  description: "Игра для компании: держите бункер, играйте с телефонов и ищите того, кто по ночам ест сгущёнку.",
  robots: { index: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2f6b5e",
  colorScheme: "only light",
};

export default function GameLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={`${text.variable} ${display.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
