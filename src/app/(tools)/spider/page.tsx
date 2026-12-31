import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Price spider · Echlon",
  description: "An Android app that looks for the best full price, with tax, delivery and fees.",
  robots: { index: false, follow: false },
};

const code = "block break-all rounded-lg border border-white/15 bg-black/40 px-4 py-3 text-sm text-white select-all";

export default function SpiderPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-14 leading-relaxed cursor-auto">
      <h1 className="text-4xl font-bold text-white">Price spider</h1>
      <p className="mt-4">
        Looks for the best full price, with tax, delivery and fees, for products, apps, clothes, cars and homes.
        No AI and no account.
      </p>

      <a
        href="/spider/price-spider.apk"
        download
        className="mt-8 inline-block rounded-xl bg-cyan px-6 py-4 font-bold text-black cursor-pointer"
      >
        Download for Android (1.8, 0.5 MB)
      </a>
      <p className="mt-3 text-sm opacity-80">
        Android 10 or newer. Open the downloaded file and allow installing from your browser. A newer version installs
        over the old one and keeps watched prices.
      </p>

      <h2 className="mt-12 text-2xl font-bold text-white">Free search of the whole web</h2>
      <p className="mt-3">
        The app can use your own SearXNG, which has no monthly limit. On a Linux server that already runs nginx with
        HTTPS, run this as root:
      </p>
      <code className={`mt-3 ${code}`}>curl -fsSL https://echlon.dev/spider/searxng.sh | bash</code>
      <p className="mt-3">
        It needs no Docker. At the end it prints an address. In the app open <strong>Sources</strong>, then{" "}
        <strong>Search the whole web</strong>, choose <strong>SearXNG</strong> and paste it. The address holds a random
        key, so keep it to yourself.
      </p>
      <p className="mt-3 text-sm opacity-80">To remove it:</p>
      <code className={`mt-2 ${code}`}>curl -fsSL https://echlon.dev/spider/searxng.sh | bash -s remove</code>
    </main>
  );
}
