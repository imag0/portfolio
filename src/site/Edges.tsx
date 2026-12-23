"use client";

import { useEffect } from "react";

const BANDS = "main > section:not(.pilot), .pilot-scene, .pilot .split, .site-footer";

/**
 * Matches the browser's own bars to the page. Older iOS tints the status bar from theme-color; iOS 26 and the overscroll area
 * use the body colour, which goes dark again at the footer so the page never ends in a pale strip.
 */
export function Edges() {
  useEffect(() => {
    const { body } = document;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const footer = document.querySelector(".site-footer");
    const first = meta?.content;
    let top = "";
    let atEnd = false;
    const paint = () => {
      if (top && meta) meta.content = top;
      body.style.backgroundColor = atEnd ? "" : top;
    };
    const topEdge = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) if (isIntersecting) top = colourOf(target);
      paint();
    }, { rootMargin: "0px 0px -99% 0px" });
    const end = new IntersectionObserver(([entry]) => {
      atEnd = entry.isIntersecting;
      paint();
    });
    document.querySelectorAll(BANDS).forEach((band) => topEdge.observe(band));
    if (footer) end.observe(footer);
    return () => {
      topEdge.disconnect();
      end.disconnect();
      body.style.backgroundColor = "";
      if (meta && first) meta.content = first;
    };
  }, []);
  return null;
}

function colourOf(band: Element) {
  const own = getComputedStyle(band).backgroundColor;
  const clear = own === "transparent" || own === "rgba(0, 0, 0, 0)";
  return clear ? getComputedStyle(band.closest("main") ?? document.body).backgroundColor : own;
}
