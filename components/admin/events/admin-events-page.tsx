'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import MutationConfigs from '@/configs/api/mutation-config';
import QueryConfigs from '@/configs/api/query-config';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import useCustomizeQuery from '@/hooks/use-customize-query';
import type { AdminEvent } from '@/interfaces/event';
import { formatPrice } from '@/lib/utils';
import { AdminListSkeleton, AdminRowsSkeleton } from '@/components/admin/admin-skeletons';

const eventsKey = ['admin', 'events'] as const;

function EventEditor({ event, onSaved }: { event?: AdminEvent; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(event?.name ?? '');
  const [active, setActive] = useState(event?.isActive ?? false);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [prices, setPrices] = useState(() => Object.fromEntries(
    (event?.products ?? []).map((item) => [item.productId, item.priceOverrideCents?.toString() ?? '']),
  ));
  const products = useInfiniteQuery({
    queryKey: ['admin', 'event-products'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => QueryConfigs.fetchAdminProducts({
      productType: 'kuji', status: 'active', sort: 'name_asc', limit: 50, cursor: pageParam,
    }),
    getNextPageParam: (page) => page.data.data?.nextCursor ?? undefined,
  });
  const available = products.data?.pages.flatMap((page) => page.data.data?.items ?? []) ?? [];
  const save = useCustomizeMutation({
    mutationFn: MutationConfigs.saveEvent,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: eventsKey });
      setPin('');
      setPassword('');
      onSaved();
    },
  });

  function selectProduct(id: string, selected: boolean) {
    setPrices((current) => {
      const next = { ...current };
      if (selected) next[id] = '';
      else delete next[id];
      return next;
    });
  }

  return (
    <form className="space-y-5 rounded-xl border border-border bg-card p-5" onSubmit={(submit) => {
      submit.preventDefault();
      save.mutation({
        id: event?.id,
        data: {
          name, isActive: active, password: password || undefined, staffPin: pin || undefined,
          products: Object.entries(prices).map(([productId, price]) => ({
            productId, priceOverrideCents: price === '' ? null : Number(price),
          })),
        },
      });
    }}>
      <h2 className="text-lg font-semibold">{event ? 'Edit event' : 'New event'}</h2>
      <label className="block space-y-2 text-sm font-medium">
        <span>Event name</span>
        <Input value={name} onChange={(change) => setName(change.target.value)} required maxLength={200} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-2 text-sm font-medium">
          <span>{event ? 'New event password' : 'Event password'}</span>
          <Input type="password" autoComplete="new-password" value={password} onChange={(change) => setPassword(change.target.value)}
            required={!event} minLength={8} maxLength={128} />
        </label>
        <label className="block space-y-2 text-sm font-medium">
          <span>{event ? 'New staff PIN' : 'Staff PIN'}</span>
          <Input type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(change) => setPin(change.target.value)}
            required={!event} pattern="[0-9]{4}" maxLength={4} title="Four digits" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(change) => setActive(change.target.checked)} />
        Active event
      </label>
      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold">Kuji sets</legend>
        {products.isPending && <AdminRowsSkeleton rows={4} label="Loading products" />}
        {products.isError && <p role="alert">Could not load all products.</p>}
        {available.filter((product) => product.currency === 'CAD').map((product) => {
          const selected = Object.hasOwn(prices, product.id);
          return (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3" key={product.id}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selected} onChange={(change) => selectProduct(product.id, change.target.checked)} />
                {product.name} · {formatPrice(product.priceCents, product.currency)}
              </label>
              {selected && <Input type="number" min={1} max={2_147_483_647} step={1} value={prices[product.id]}
                aria-label={`Price override in cents for ${product.name}`} placeholder="Override (cents)"
                className="w-40" onChange={(change) => setPrices({ ...prices, [product.id]: change.target.value })} />}
            </div>
          );
        })}
        {products.hasNextPage && <Button type="button" variant="outline" onClick={() => void products.fetchNextPage()}
          disabled={products.isFetchingNextPage}>More products</Button>}
        {!products.hasNextPage && products.isSuccess && Object.keys(prices).filter((id) => !available.some((item) => item.id === id)).map((id) =>
          <Button key={id} type="button" variant="outline" onClick={() => selectProduct(id, false)}>Remove unavailable set</Button>)}
      </fieldset>
      {save.errorMessage && <p role="alert" className="text-sm text-destructive">{save.errorMessage}</p>}
      <Button type="submit" disabled={save.isPending}>Save event</Button>
    </form>
  );
}

export default function AdminEventsPage() {
  const [selected, setSelected] = useState<string | null>(null);
  const events = useCustomizeQuery({ queryKey: eventsKey, queryFn: QueryConfigs.fetchAdminEvents });
  const configured = events.data?.data.data ?? [];
  const current = configured.find((event) => event.id === selected);

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Events</h1>
        <div className="flex gap-2">
          <Button asChild variant="outline"><Link href="/event">Open kiosk</Link></Button>
          <Button onClick={() => setSelected('new')}>New event</Button>
        </div>
      </div>
      {events.isPending && <AdminListSkeleton rows={4} label="Loading events" />}
      {events.isError && <p role="alert">Could not load events.</p>}
      {events.isSuccess && configured.length === 0 && <p role="status">No events found.</p>}
      {configured.length > 0 && <ul className="divide-y rounded-xl border border-border bg-card">
        {configured.map((event) => (
          <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><p className="font-semibold">{event.name}</p>
              <p className="text-sm text-muted-foreground">{event.isActive ? 'Active' : 'Inactive'} · {event.products.length} sets</p></div>
            <Button variant="outline" onClick={() => setSelected(event.id)}>Edit</Button>
          </li>
        ))}
      </ul>}
      {selected && (selected === 'new' || current) && <EventEditor key={selected} event={current} onSaved={() => setSelected(null)} />}
    </section>
  );
}
