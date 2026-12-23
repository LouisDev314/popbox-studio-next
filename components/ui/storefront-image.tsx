'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface IStorefrontImageProps {
  alt: string;
  className?: string;
  fallbackClassName?: string;
  fallbackSrc?: string | null;
  fetchPriority?: 'high' | 'low' | 'auto';
  imageClassName?: string;
  label?: string;
  onImageLoad?: (image: HTMLImageElement) => void;
  revealImmediately?: boolean;
  sizes: string;
  skeletonClassName?: string;
  src?: string | null;
  priority?: boolean;
  loading?: 'eager' | 'lazy' | undefined;
  unoptimized?: boolean;
}

function buildFallbackLabel(label: string) {
  const trimmedLabel = label.trim();

  if (!trimmedLabel) {
    return 'PB';
  }

  const words = trimmedLabel.split(/\s+/).slice(0, 2);
  const initials = words.map((word) => word[0]?.toUpperCase() ?? '').join('');

  return initials || trimmedLabel.slice(0, 2).toUpperCase();
}

export function StorefrontImage(props: IStorefrontImageProps) {
  const { onImageLoad } = props;
  // Fading in needs JavaScript, so the images shoppers see first must not wait for it.
  const isVisibleBeforeLoad = Boolean(props.revealImmediately || props.priority);
  const [currentSrc, setCurrentSrc] = useState(props.src ?? null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  // The optimizer can fail transiently (timeouts, cold cache); retry the original file once before giving up.
  const [isUnoptimizedRetry, setIsUnoptimizedRetry] = useState(false);
  const imageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setCurrentSrc(props.src ?? null);
    setIsLoaded(false);
    setHasError(false);
    setIsUnoptimizedRetry(false);
  }, [props.src, props.fallbackSrc, props.priority]);

  useEffect(() => {
    const image = imageRef.current;
    let isMounted = true;

    queueMicrotask(() => {
      if (isMounted && image?.complete && image.naturalWidth > 0) {
        setIsLoaded(true);
        onImageLoad?.(image);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [currentSrc, onImageLoad]);

  if (currentSrc && !hasError) {
    return (
      <div className={cn('relative h-full w-full', props.className)}>
        {!props.revealImmediately && !isLoaded ? (
          <Skeleton
            aria-hidden="true"
            data-testid="storefront-image-skeleton"
            className={cn('absolute inset-0 h-full w-full rounded-none', props.skeletonClassName)}
          />
        ) : null}
        <Image
          ref={imageRef}
          src={currentSrc}
          alt={props.alt}
          fill
          sizes={props.sizes}
          className={cn(
            'object-cover',
            isVisibleBeforeLoad
              ? 'opacity-100'
              : ['transition-opacity duration-200', isLoaded ? 'opacity-100' : 'opacity-0'],
            props.imageClassName,
          )}
          fetchPriority={props.fetchPriority}
          onError={() => {
            if (!props.unoptimized && !isUnoptimizedRetry) {
              setIsUnoptimizedRetry(true);
              setIsLoaded(false);
              return;
            }

            if (props.fallbackSrc && currentSrc !== props.fallbackSrc) {
              setCurrentSrc(props.fallbackSrc);
              setIsUnoptimizedRetry(false);
              setIsLoaded(false);
              return;
            }

            setHasError(true);
          }}
          loading={props.loading ?? (props.priority ? 'eager' : undefined)}
          onLoad={(event) => {
            setIsLoaded(true);
            onImageLoad?.(event.currentTarget);
          }}
          priority={props.priority ?? false}
          unoptimized={props.unoptimized || isUnoptimizedRetry}
        />
      </div>
    );
  }

  const fallbackLabel = buildFallbackLabel(props.label ?? props.alt);

  return (
    <div
      role="img"
      aria-label={props.alt}
      className={cn(
        'flex h-full w-full items-center justify-center bg-muted/65 text-center',
        props.className,
      )}
    >
      <div
        className={cn(
          'rounded-full border border-border/60 bg-background/70 px-4 py-2 text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground shadow-sm backdrop-blur-sm',
          props.fallbackClassName,
        )}
      >
        {fallbackLabel}
      </div>
    </div>
  );
}
