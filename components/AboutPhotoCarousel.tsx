"use client";

import { useState } from "react";
import CornerCard from "./CornerCard";

type Photo = { src: string; caption: string };

export default function AboutPhotoCarousel({ photos }: { photos: Photo[] }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const photo = photos[photoIndex];

  function showPrev() {
    setPhotoIndex((i) => (i - 1 + photos.length) % photos.length);
  }

  function showNext() {
    setPhotoIndex((i) => (i + 1) % photos.length);
  }

  return (
    <div>
      <CornerCard className="p-2">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[2px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={photo.src}
            src={photo.src}
            alt="Maako Fangajei"
            width={520}
            height={679}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover grayscale-[15%]"
          />

          <button
            type="button"
            onClick={showPrev}
            aria-label="previous photo"
            className="absolute left-1 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full bg-paper/70 font-mono text-xs text-secondary hover:text-accent focus-visible:text-accent outline-none"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={showNext}
            aria-label="next photo"
            className="absolute right-1 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full bg-paper/70 font-mono text-xs text-secondary hover:text-accent focus-visible:text-accent outline-none"
          >
            ›
          </button>
          <div className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 gap-1">
            {photos.map((p, i) => (
              <span
                key={p.src}
                className={`h-1 w-1 rounded-full ${
                  i === photoIndex ? "bg-accent" : "bg-paper/70"
                }`}
              />
            ))}
          </div>
        </div>
      </CornerCard>
      <p className="mt-2 font-mono text-xs text-muted">{photo.caption}</p>
    </div>
  );
}
