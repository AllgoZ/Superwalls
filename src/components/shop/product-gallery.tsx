"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ProductImage } from "@/components/common/product-image";
import { cn } from "@/lib/utils";
import type { ProductImage as ProductImageData } from "@/lib/types";

/**
 * Swipeable gallery: a native scroll-snap row, so the browser handles the touch, momentum and snapping (smooth at
 * 60 fps, no script on the scroll path). The thumbnail strip, dots and arrows only follow / drive that scroll position.
 * Only the first picture loads eagerly; the others load as they come near.
 */
export function ProductGallery({ images, name }: { images: ProductImageData[]; name: string }) {
  const slides: (ProductImageData | undefined)[] = images.length > 0 ? images : [undefined];
  const [activeIndex, setActiveIndex] = useState(0);
  const scroller = useRef<HTMLUListElement>(null);
  const frame = useRef(0);
  const many = slides.length > 1;

  const onScroll = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = scroller.current;
      if (el && el.clientWidth > 0) setActiveIndex(Math.round(el.scrollLeft / el.clientWidth));
    });
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const goTo = useCallback((index: number) => {
    const el = scroller.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(slides.length - 1, index)) * el.clientWidth, behavior: "smooth" });
  }, [slides.length]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <ul
          ref={scroller}
          onScroll={onScroll}
          aria-label="Product images"
          aria-roledescription="carousel"
          className="relative flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain bg-soft [scrollbar-width:none] md:rounded-3xl [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((image, index) => (
            <li
              key={image?.src ?? "empty"}
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${slides.length}`}
              className="w-full shrink-0 snap-center snap-always"
            >
              <ProductImage
                src={image?.src}
                alt={image?.alt ?? name}
                sizes="(min-width: 768px) 50vw, 100vw"
                priority={index === 0}
              />
            </li>
          ))}
        </ul>

        {many ? (
          <>
            <span className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold text-white tabular-nums md:hidden" aria-hidden>
              {activeIndex + 1} / {slides.length}
            </span>
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5 md:hidden" aria-hidden>
              {slides.map((_, index) => (
                <span key={index} className={cn("h-1.5 rounded-full bg-white/90 shadow-sm transition-all", index === activeIndex ? "w-4" : "w-1.5 opacity-70")} />
              ))}
            </div>
            <button
              type="button"
              onClick={() => goTo(activeIndex - 1)}
              disabled={activeIndex === 0}
              aria-label="Previous image"
              className="absolute top-1/2 left-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow transition-opacity hover:bg-white disabled:opacity-0 md:flex"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => goTo(activeIndex + 1)}
              disabled={activeIndex === slides.length - 1}
              aria-label="Next image"
              className="absolute top-1/2 right-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow transition-opacity hover:bg-white disabled:opacity-0 md:flex"
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </>
        ) : null}
      </div>

      {many ? (
        <ul className="relative flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] md:px-0" aria-label="Choose an image">
          {slides.map((image, index) => (
            <li key={image?.src ?? index} className="shrink-0">
              <button
                type="button"
                onClick={() => goTo(index)}
                aria-label={`Show image ${index + 1} of ${slides.length}`}
                aria-current={index === activeIndex}
                className={cn(
                  "block w-14 overflow-hidden rounded-xl border-2 transition-colors sm:w-16",
                  index === activeIndex ? "border-brand-blue" : "border-transparent",
                )}
              >
                <ProductImage src={image?.src} alt="" sizes="64px" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
