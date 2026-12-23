type SceneProps = { name: string; alt: string; wide: [number, number]; tall?: [number, number]; priority?: boolean };

/** A full-bleed rendering with a separate portrait crop for phones. */
export function Scene({ name, alt, wide, tall, priority }: SceneProps) {
  return (
    <picture>
      {tall && <source media="(max-width: 820px)" srcSet={`/media/${name}-tall-720.webp 720w, /media/${name}-tall.webp ${tall[0]}w`} sizes="100vw" width={tall[0]} height={tall[1]} />}
      <img
        src={`/media/${name}.webp`}
        srcSet={`/media/${name}-1440.webp 1440w, /media/${name}.webp ${wide[0]}w`}
        sizes="100vw"
        width={wide[0]}
        height={wide[1]}
        alt={alt}
        fetchPriority={priority ? "high" : undefined}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
      />
    </picture>
  );
}
