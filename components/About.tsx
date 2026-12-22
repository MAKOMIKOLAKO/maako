import { bio } from "@/lib/content";
import AboutPhotoCarousel from "./AboutPhotoCarousel";
import CornerCard from "./CornerCard";
import SectionHeader from "./SectionHeader";

export default function About() {
  const photo = bio.photos[0];
  const hasMultiplePhotos = bio.photos.length > 1;

  return (
    <section id="about" className="pt-24 pb-12">
      <SectionHeader index="about" title="about" />

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,240px)_1fr] gap-10">
        {hasMultiplePhotos ? (
          <AboutPhotoCarousel photos={bio.photos} />
        ) : (
          <div>
            <CornerCard interactive={false} className="p-2">
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[2px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.src}
                  alt="Maako Fangajei"
                  width={520}
                  height={679}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover grayscale-[15%]"
                />
              </div>
            </CornerCard>
            <p className="mt-2 font-mono text-xs text-muted">{photo.caption}</p>
          </div>
        )}

        <div className="md:pl-10 md:border-l md:border-line">
          <dl className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-4 md:gap-2 font-mono text-xs mb-8">
            {bio.stats.map((stat) => (
              <div key={stat.label} className="flex md:gap-2">
                <dt className="text-muted">{stat.label}:</dt>
                <dd className="text-secondary md:inline">{stat.value}</dd>
              </div>
            ))}
          </dl>

          <div className="space-y-4 text-secondary text-[15px] leading-relaxed">
            {bio.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
