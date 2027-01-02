'use client';

import useEmblaCarousel from 'embla-carousel-react';
import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { type IPhotoPreview, ProductPhotoViewer } from '@/components/product/product-photo-viewer';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { useLoadedSlides } from '@/hooks/use-loaded-slides';
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion';
import { type IProduct } from '@/interfaces/product';
import { cn } from '@/lib/utils';
import {
  getProductCoverImageIndex,
  getProductImageAltText,
  getSortedProductImages,
} from '@/utils/product-images';

// 3x phones ask for 62vw, which picks the 828px file instead of the 1280px one, as the home hero does.
const MAIN_IMAGE_SIZES =
  '(max-width: 639px) and (min-resolution: 2.5dppx) 62vw, (max-width: 639px) calc(100vw - 32px), (max-width: 767px) calc(100vw - 48px), (max-width: 1023px) 344px, (max-width: 1279px) calc(100vw - 672px), 608px';

interface IProductGalleryProps {
  product: IProduct;
  priority?: boolean;
}

export function ProductGallery(props: IProductGalleryProps) {
  const images = getSortedProductImages(props.product);
  const [initialIndex] = useState(() => getProductCoverImageIndex(props.product));
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const mainFrameRef = useRef<HTMLDivElement | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [viewerPreview, setViewerPreview] = useState<IPhotoPreview | null>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const hasMultipleImages = images.length > 1;
  const emblaOptions = useMemo(
    () => ({ startIndex: initialIndex, watchDrag: hasMultipleImages }),
    [hasMultipleImages, initialIndex],
  );
  const [emblaRef, emblaApi] = useEmblaCarousel(emblaOptions);
  const loadedSlides = useLoadedSlides(emblaApi, images.length, initialIndex);

  useEffect(() => {
    if (!emblaApi) {
      return undefined;
    }

    const syncActiveIndex = () => setActiveIndex(emblaApi.selectedScrollSnap());
    emblaApi.on('select', syncActiveIndex);

    return () => {
      emblaApi.off('select', syncActiveIndex);
    };
  }, [emblaApi]);

  const showImage = (index: number) => {
    setActiveIndex(index);
    emblaApi?.scrollTo(index, prefersReducedMotion);
  };

  const openViewer = (event: MouseEvent<HTMLButtonElement>, imageId: string) => {
    const photo = event.currentTarget.querySelector('img');

    setViewerPreview(photo && photo.naturalWidth > 0 && photo.naturalHeight > 0
      ? { imageId, ratio: photo.naturalWidth / photo.naturalHeight, src: photo.currentSrc || photo.src }
      : null);
    setIsViewerOpen(true);
  };

  return (
    <div className="flex flex-col gap-2 md:gap-4">
      <div ref={mainFrameRef} className="relative aspect-square w-full overflow-hidden rounded-2xl border border-border/50 bg-muted/20">
        {images.length === 0 ? (
          <StorefrontImage
            alt={getProductImageAltText(props.product.name, undefined)}
            label={props.product.name}
            sizes={MAIN_IMAGE_SIZES}
          />
        ) : (
          <div ref={emblaRef} className="h-full overflow-hidden">
            <div
              className="flex h-full touch-pan-y touch-pinch-zoom"
              // Kuji products open on their second image; place it before the carousel starts.
              style={initialIndex > 0 ? { transform: `translate3d(-${initialIndex * 100}%, 0, 0)` } : undefined}
            >
              {images.map((image, index) => (
                <div key={image.id} className="h-full min-w-0 flex-[0_0_100%]" inert={index !== activeIndex}>
                  {loadedSlides.has(index) || index === activeIndex ? (
                    <button
                      type="button"
                      aria-label={hasMultipleImages ? `Enlarge photo ${index + 1} of ${images.length}` : 'Enlarge photo'}
                      aria-haspopup="dialog"
                      className="relative block h-full w-full cursor-zoom-in rounded-2xl focus-visible:outline-none after:pointer-events-none after:absolute after:inset-0 after:rounded-2xl after:ring-ring after:ring-inset focus-visible:after:ring-3"
                      onClick={(event) => openViewer(event, image.id)}
                    >
                      <StorefrontImage
                        src={image.url}
                        alt={getProductImageAltText(props.product.name, image.altText, index + 1)}
                        label={props.product.name}
                        priority={props.priority && index === initialIndex}
                        sizes={MAIN_IMAGE_SIZES}
                      />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}
        {images.length > 0 ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-4 right-4 flex size-9 items-center justify-center rounded-full bg-background text-foreground shadow-sm"
          >
            <Maximize2 className="size-4" />
          </span>
        ) : null}
        {hasMultipleImages ? (
          <div className="pointer-events-none absolute right-4 bottom-4 rounded-full bg-background px-3 py-1 text-xs font-medium text-foreground shadow-sm">
            {activeIndex + 1} / {images.length}
          </div>
        ) : null}
      </div>

      {hasMultipleImages ? (
        // One set of controls: dots under the photo on phones, thumbnails from tablets up.
        <div className="flex flex-wrap justify-center md:flex-nowrap md:justify-start md:gap-3 md:-mx-1 md:overflow-x-auto md:p-1">
          {images.map((image, index) => {
            const isActive = activeIndex === index;

            return (
              <button
                key={image.id}
                type="button"
                aria-label={`View image ${index + 1} of ${images.length}`}
                aria-pressed={isActive}
                onClick={() => showImage(index)}
                className={cn(
                  'relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:block md:size-20 md:overflow-hidden md:rounded-2xl md:border md:focus-visible:ring-offset-2 lg:size-24',
                  isActive
                    ? 'md:border-primary md:bg-primary/5 md:shadow-sm'
                    : 'md:border-border/60 md:hover:border-primary/30',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-2 rounded-full transition-all motion-reduce:transition-none md:hidden',
                    isActive ? 'w-5 bg-primary' : 'w-2 bg-foreground/25',
                  )}
                />
                <span className="hidden h-full w-full md:block">
                  <StorefrontImage
                    src={image.url}
                    alt={getProductImageAltText(props.product.name, image.altText, index + 1)}
                    label={props.product.name}
                    sizes="96px"
                  />
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <ProductPhotoViewer
        activeIndex={activeIndex}
        images={images}
        isOpen={isViewerOpen}
        onActiveIndexChange={showImage}
        // The shopper may have moved to another photo, so the one that opened the viewer can be off screen.
        onClosed={() => mainFrameRef.current?.querySelector<HTMLElement>(':scope :not([inert]) > button')?.focus()}
        onOpenChange={setIsViewerOpen}
        preview={viewerPreview}
        productName={props.product.name}
      />
    </div>
  );
}
