'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  getRevealVariant,
  prefersReducedMotion,
  useRevealViewport,
  type TRevealVariant,
} from '@/hooks/use-reveal-viewport';

export interface IKujiRevealSource {
  src: string;
  poster?: string;
}

export const KUJI_REVEAL_SOURCES: Record<TRevealVariant, IKujiRevealSource> = {
  desktop: { src: '/kuji-reveal-desktop.mp4', poster: '/kuji-reveal-poster-desktop.webp' },
  mobile: { src: '/kuji-reveal-mobile.mp4', poster: '/kuji-reveal-poster-mobile.webp' },
};

export type TKujiRevealEndReason = 'ended' | 'skipped' | 'error' | 'blocked' | 'timeout' | 'reduced-motion';

// The film is 6.05 s. If playback has not started within START_TIMEOUT_MS, or is still running at
// MAX_DURATION_MS (stalled buffering), the customer goes straight to their result. The cap leaves
// room for a film that starts just inside the start timeout to play to its end.
const START_TIMEOUT_MS = 5000;
const MAX_DURATION_MS = 14000;
const PLAY_FAILURE_SKIP_MS = 150;

interface IKujiRevealPlayerProps {
  onComplete: (reason: TKujiRevealEndReason) => void;
  onSkip?: () => void;
  onStart?: (variant: TRevealVariant) => void;
  sources?: Record<TRevealVariant, IKujiRevealSource>;
}

/**
 * Presentation-only reveal film. It never touches the draw itself: the reveal request is already in
 * flight when this mounts, and the result is shown by the parent once onComplete fires.
 * onComplete fires exactly once per mount, whatever ends playback (end, skip, error, blocked autoplay,
 * timeout or reduced motion). The variant is chosen once per mount, so resizing or rotating mid-reveal
 * keeps the same film playing; the next draw mounts a fresh player and chooses again.
 */
export function KujiRevealPlayer({
  onComplete,
  onSkip,
  onStart,
  sources = KUJI_REVEAL_SOURCES,
}: IKujiRevealPlayerProps) {
  const [variant] = useState(getRevealVariant);
  const [isReducedMotion] = useState(prefersReducedMotion);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasCompletedRef = useRef(false);
  const hasStartedRef = useRef(false);
  const timeoutsRef = useRef<number[]>([]);
  const playAttemptIdRef = useRef(0);
  const callbacksRef = useRef({ onComplete, onSkip, onStart });

  useEffect(() => {
    callbacksRef.current = { onComplete, onSkip, onStart };
  }, [onComplete, onSkip, onStart]);

  const clearTimers = useCallback(() => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
  }, []);

  const complete = useCallback((reason: TKujiRevealEndReason) => {
    if (hasCompletedRef.current) {
      return;
    }

    hasCompletedRef.current = true;
    clearTimers();
    callbacksRef.current.onComplete(reason);
  }, [clearTimers]);

  const handlePlaying = useCallback(() => {
    if (hasStartedRef.current || hasCompletedRef.current) {
      return;
    }

    hasStartedRef.current = true;
    callbacksRef.current.onStart?.(variant);
  }, [variant]);

  const handleSkip = useCallback(() => {
    if (hasCompletedRef.current) {
      return;
    }

    callbacksRef.current.onSkip?.();
    complete('skipped');
  }, [complete]);

  useEffect(() => {
    if (isReducedMotion) {
      complete('reduced-motion');
      return undefined;
    }

    const video = videoRef.current;
    const playAttemptId = playAttemptIdRef.current + 1;

    playAttemptIdRef.current = playAttemptId;

    if (!video) {
      complete('error');
      return undefined;
    }

    timeoutsRef.current.push(
      window.setTimeout(() => {
        if (!hasStartedRef.current) {
          complete('timeout');
        }
      }, START_TIMEOUT_MS),
      window.setTimeout(() => complete('timeout'), MAX_DURATION_MS),
    );

    // A rejection from an earlier attempt (e.g. Strict Mode's mount/unmount/mount) must not end the
    // attempt that is actually playing.
    const handlePlayFailure = () => {
      if (playAttemptIdRef.current !== playAttemptId || hasCompletedRef.current) {
        return;
      }

      timeoutsRef.current.push(window.setTimeout(() => complete('blocked'), PLAY_FAILURE_SKIP_MS));
    };

    try {
      const playResult = video.play();

      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(handlePlayFailure);
      }
    } catch {
      handlePlayFailure();
    }

    return () => {
      playAttemptIdRef.current += 1;
      clearTimers();
    };
  }, [clearTimers, complete, isReducedMotion]);

  if (isReducedMotion) {
    return null;
  }

  const source = sources[variant];

  return (
    <>
      <video
        ref={videoRef}
        controls={false}
        disablePictureInPicture
        muted
        onEnded={() => complete('ended')}
        onError={() => complete('error')}
        onPlaying={handlePlaying}
        playsInline
        poster={source.poster}
        preload="auto"
        src={source.src}
        className="absolute inset-0 h-full w-full object-cover"
        data-reveal-variant={variant}
        data-testid="kuji-reveal-video"
      />

      <div
        className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-5 landscape:justify-end"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)',
          paddingRight: 'calc(env(safe-area-inset-right, 0px) + 1.25rem)',
        }}
      >
        <Button
          type="button"
          variant="outline"
          onClick={handleSkip}
          className="h-11 min-w-28 rounded-full border-white/30 bg-black/60 px-6 text-sm font-semibold text-white shadow-sm backdrop-blur-md hover:bg-black/70 hover:text-white"
        >
          Skip
        </Button>
      </div>
    </>
  );
}

// Warms the browser cache with only the film this viewport will play. Renders nothing on the server
// and during hydration; follows rotation so the next draw starts from cache.
export function KujiRevealVideoWarmup() {
  const variant = useRevealViewport();

  if (!variant || prefersReducedMotion()) {
    return null;
  }

  return (
    <video
      key={variant}
      aria-hidden="true"
      className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
      muted
      playsInline
      preload="auto"
      src={KUJI_REVEAL_SOURCES[variant].src}
      tabIndex={-1}
    />
  );
}
