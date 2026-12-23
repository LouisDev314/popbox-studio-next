'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import TicketDrawing from '@/components/kuji/ticket-drawing';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useQueryClient } from '@tanstack/react-query';

const revealAll = (publicId: string) => MutationConfigs.revealEventDraw({ publicId });

const revealSingle: typeof MutationConfigs.revealTicket = async (input) => {
  const response = await MutationConfigs.revealEventDraw(input);
  const ticket = response.data.data?.revealed.find((item) => item.id === input.ticketId);
  if (!ticket) throw new Error('The revealed ticket is unavailable.');
  return {
    ...response,
    data: {
      ...response.data,
      data: ticket,
    },
  };
};

export default function EventDrawing({ publicId }: { publicId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const privateView = useRef<HTMLDivElement>(null);
  const { data, isPending, isError, refetch } = useCustomizeQuery({
    queryKey: ['event', 'draw', publicId],
    queryFn: () => QueryConfigs.fetchEventDraw(publicId),
    retry: false,
    gcTime: 0,
  });
  const close = useCustomizeMutation({
    mutationFn: MutationConfigs.closeEventDraw,
    onSuccess: () => {
      if (privateView.current) privateView.current.hidden = true;
      queryClient.removeQueries({ queryKey: ['event'] });
      router.replace('/event');
    },
  });

  useEffect(() => {
    const hide = () => {
      if (privateView.current) privateView.current.hidden = true;
    };
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      void refetch().then((result) => {
        if (result.isSuccess && result.data?.data.data && privateView.current) privateView.current.hidden = false;
      });
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [refetch]);

  const draw = data?.data.data;
  if (isPending) {
    return (
      <div role="status" aria-label="Loading your tickets" className="space-y-4">
        <Skeleton className="h-8 w-56 max-w-full rounded-xl" />
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {Array.from({ length: 10 }).map((_, index) => (
            <Skeleton key={index} className="aspect-[3/4] rounded-xl" />
          ))}
        </div>
      </div>
    );
  }
  if (isError || !draw) return (
    <div className="flex flex-wrap items-center gap-4">
      <p role="status">This drawing is unavailable.</p>
      <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
      <Button asChild variant="ghost"><Link href="/event">Back to event</Link></Button>
    </div>
  );

  return (
    <div ref={privateView}>
      <TicketDrawing key={publicId} publicId={publicId} initialViewData={draw}
        fetchTickets={QueryConfigs.fetchEventDraw} revealTicket={revealSingle} revealAllTickets={revealAll}
        skipPostVideoResults
        completeMessage="All your prizes have been revealed."
        pendingMessage="Open a ticket to reveal it, or use Reveal All."
        completionAction={<div className="space-y-3">
          {close.errorMessage && <p role="alert" className="text-sm text-destructive">{close.errorMessage}</p>}
          <Button className="h-14" disabled={close.isPending} onClick={() => close.mutation(publicId)}>Next Customer</Button>
        </div>}
      />
    </div>
  );
}
