'use client';

import { useCallback, useRef, useState } from 'react';
import type { IKujiRevealTicket, TKujiRevealOverlayMode } from '@/components/kuji/kuji-reveal-overlay';
import { useFocusRevealedPrize } from '@/hooks/use-focus-revealed-prize';

interface IAccountRevealRun {
  isFilmComplete: boolean;
  mode: TKujiRevealOverlayMode;
  ticketIds: string[];
  /** Null until the backend has answered. */
  tickets: IKujiRevealTicket[] | null;
}

/**
 * Plays the reveal film while the reveal request runs, then holds the result until the customer closes it.
 * The request never waits for the film, and the prize is never shown before the film has ended.
 */
export function useAccountReveal() {
  const [run, setRun] = useState<IAccountRevealRun | null>(null);
  const isRequestInFlightRef = useRef(false);
  const focusResult = useFocusRevealedPrize();

  const play = useCallback(async (
    mode: TKujiRevealOverlayMode,
    ticketIds: string[],
    request: () => Promise<IKujiRevealTicket[]>,
  ) => {
    if (isRequestInFlightRef.current || ticketIds.length === 0) return;
    isRequestInFlightRef.current = true;
    setRun({ isFilmComplete: false, mode, ticketIds, tickets: null });

    try {
      const tickets = await request();
      setRun((current) => current && { ...current, tickets });
    } catch (error) {
      focusResult(ticketIds[0]);
      setRun(null);
      throw error;
    } finally {
      isRequestInFlightRef.current = false;
    }
  }, [focusResult]);

  const completeFilm = useCallback(() => {
    setRun((current) => current && { ...current, isFilmComplete: true });
  }, []);

  const close = useCallback(() => {
    focusResult(run?.ticketIds[0] ?? null);
    setRun(null);
  }, [focusResult, run]);

  return { close, completeFilm, play, run };
}

export type TAccountReveal = ReturnType<typeof useAccountReveal>;
