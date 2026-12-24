export function Tablet({ alt, note }: { alt: string; note: string }) {
  return (
    <figure className="tablet">
      <div className="bezel">
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized file */}
        <img src="/media/nereus-live.webp" srcSet="/media/nereus-live-1100.webp 1100w, /media/nereus-live.webp 2000w" sizes="(max-width: 1000px) 92vw, 56vw" alt={alt} width={2000} height={1280} loading="lazy" decoding="async" />
      </div>
      <figcaption>{note}</figcaption>
    </figure>
  );
}
