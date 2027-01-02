'use client';

import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type TouchEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { StorefrontImage } from '@/components/ui/storefront-image';
import type { IProductImage } from '@/interfaces/product';
import { cn } from '@/lib/utils';
import { getProductImageAltText } from '@/utils/product-images';

const ZOOM_SCALE = 2;
const SWIPE_DISTANCE_PX = 50;
// Under the photo on phones, where they would cover it; at its sides from small tablets up.
const ARROW_CLASS_NAME =
  'absolute bottom-1.5 z-10 size-11 rounded-full border-white/35 bg-background/85 hover:bg-background sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2';

/** The copy already on the page: shown at once, in the right shape, while the larger file loads. */
export interface IPhotoPreview {
  imageId: string;
  /** Width divided by height. */
  ratio: number;
  src: string;
}

interface IViewerPhotoProps {
  alt: string;
  image: IProductImage;
  label: string;
  onClose: () => void;
  onZoomChange: (isZoomed: boolean) => void;
  preview: IPhotoPreview | null;
}

function ViewerPhoto(props: IViewerPhotoProps) {
  const { onZoomChange } = props;
  const [ratio, setRatio] = useState(props.preview?.ratio ?? 1);
  const [isZoomed, setIsZoomed] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  // Where in the photo to zoom in, from 0 to 1 on each side.
  const focusPointRef = useRef({ x: 0.5, y: 0.5 });

  const scrollToFocusPoint = () => {
    const scroller = scrollerRef.current;

    if (scroller) {
      scroller.scrollLeft = focusPointRef.current.x * (scroller.scrollWidth - scroller.clientWidth);
      scroller.scrollTop = focusPointRef.current.y * (scroller.scrollHeight - scroller.clientHeight);
    }
  };

  useLayoutEffect(() => {
    if (isZoomed) {
      scrollToFocusPoint();
    }
  }, [isZoomed]);

  const toggleZoom = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    // A keyboard press has no position, so it zooms into the middle.
    focusPointRef.current = event.detail === 0
      ? { x: 0.5, y: 0.5 }
      : { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
    setIsZoomed(!isZoomed);
    onZoomChange(!isZoomed);
  };

  // A mouse has no easy way to scroll sideways, so the zoomed photo follows it. Touch scrolls as usual.
  const followMouse = (event: PointerEvent<HTMLDivElement>) => {
    if (!isZoomed || event.pointerType !== 'mouse') {
      return;
    }

    const box = event.currentTarget.getBoundingClientRect();
    focusPointRef.current = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
    scrollToFocusPoint();
  };

  return (
    <div
      ref={scrollerRef}
      className="absolute inset-0 flex overflow-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          props.onClose();
        }
      }}
      onPointerMove={followMouse}
    >
      <button
        type="button"
        aria-label={isZoomed ? 'Zoom out' : 'Zoom in'}
        className={cn(
          'relative m-auto shrink-0 overflow-hidden rounded-2xl bg-muted bg-cover bg-center focus-visible:outline-none after:pointer-events-none after:absolute after:inset-0 after:rounded-2xl after:ring-ring after:ring-inset focus-visible:after:ring-3',
          isZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in',
        )}
        // The frame takes the photo's own shape: as large as fits the screen, with nothing cropped or padded.
        style={{
          aspectRatio: ratio,
          backgroundImage: props.preview ? `url(${JSON.stringify(props.preview.src)})` : undefined,
          width: `calc(min(100cqw, 72rem, min(100cqh, 72rem) * ${ratio}) * ${isZoomed ? ZOOM_SCALE : 1})`,
        }}
        onClick={toggleZoom}
      >
        <StorefrontImage
          src={props.image.url}
          alt={props.alt}
          label={props.label}
          imageClassName="object-contain"
          loading="eager"
          revealImmediately={props.preview !== null}
          sizes={isZoomed ? '200vw' : '100vw'}
          onImageLoad={(image) => {
            if (image.naturalWidth > 0 && image.naturalHeight > 0) {
              setRatio(image.naturalWidth / image.naturalHeight);
            }
          }}
        />
      </button>
    </div>
  );
}

interface IProductPhotoViewerProps {
  activeIndex: number;
  images: IProductImage[];
  isOpen: boolean;
  onActiveIndexChange: (index: number) => void;
  /** Gives keyboard focus back to the page. */
  onClosed: () => void;
  onOpenChange: (isOpen: boolean) => void;
  preview: IPhotoPreview | null;
  productName: string;
}

/** Full-screen product photos. Each keeps its own shape, and a tap or click zooms in. */
export function ProductPhotoViewer(props: IProductPhotoViewerProps) {
  const { activeIndex, images } = props;
  const [isZoomed, setIsZoomed] = useState(false);
  const swipeStartXRef = useRef<number | null>(null);
  const image = images[activeIndex];
  const hasMultipleImages = images.length > 1;

  if (!image) {
    return null;
  }

  const showNeighbour = (step: 1 | -1) => {
    setIsZoomed(false);
    props.onActiveIndexChange((activeIndex + step + images.length) % images.length);
  };

  const handleOpenChange = (isOpen: boolean) => {
    setIsZoomed(false);
    props.onOpenChange(isOpen);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Arrow keys move around a zoomed photo instead.
    if (!hasMultipleImages || isZoomed || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) {
      return;
    }

    event.preventDefault();
    showNeighbour(event.key === 'ArrowRight' ? 1 : -1);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    // Two fingers are a pinch, and one finger moves around a zoomed photo.
    swipeStartXRef.current = hasMultipleImages && !isZoomed && event.touches.length === 1
      ? event.touches[0].clientX
      : null;
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (swipeStartXRef.current === null) {
      return;
    }

    const distance = event.changedTouches[0].clientX - swipeStartXRef.current;
    swipeStartXRef.current = null;

    if (Math.abs(distance) >= SWIPE_DISTANCE_PX) {
      showNeighbour(distance < 0 ? 1 : -1);
    }
  };

  return (
    <Dialog open={props.isOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        title={`${props.productName} photos`}
        // The title says it all; without this the dialog library asks for a description.
        aria-describedby={undefined}
        data-photo-viewer=""
        className="h-full max-h-none max-w-none rounded-none border-0 bg-transparent py-14 shadow-none sm:py-16 sm:max-h-none"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          props.onClosed();
        }}
        onKeyDown={handleKeyDown}
      >
        <div
          className="relative min-h-0 [container-type:size]"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <ViewerPhoto
            key={image.id}
            alt={getProductImageAltText(props.productName, image.altText, activeIndex + 1)}
            image={image}
            label={props.productName}
            onClose={() => handleOpenChange(false)}
            onZoomChange={setIsZoomed}
            preview={props.preview?.imageId === image.id ? props.preview : null}
          />
        </div>
        {hasMultipleImages ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Previous photo"
              className={cn(ARROW_CLASS_NAME, 'left-[max(0px,calc(50%-5.5rem))] sm:left-2')}
              onClick={() => showNeighbour(-1)}
            >
              <ChevronLeft className="size-5" />
            </Button>
            <p
              aria-live="polite"
              className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-background px-3 py-1 text-xs font-medium text-foreground"
            >
              {activeIndex + 1} / {images.length}
            </p>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Next photo"
              className={cn(ARROW_CLASS_NAME, 'right-[max(0px,calc(50%-5.5rem))] sm:right-2')}
              onClick={() => showNeighbour(1)}
            >
              <ChevronRight className="size-5" />
            </Button>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
