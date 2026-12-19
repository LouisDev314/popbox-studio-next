'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import { ProductGallery } from '@/components/product/product-gallery';
import { ProductInventoryStatus } from '@/components/product/product-inventory-status';
import { KujiPrizesView } from '@/components/product/kuji-prizes-view';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { EventConfirmation, EventPaymentMethod } from '@/interfaces/event';
import type { IProduct } from '@/interfaces/product';
import { formatPrice } from '@/lib/utils';
import { getApiErrorDetails } from '@/utils/api-errors';
import { getProductCoverImage } from '@/utils/product-images';
import { getAvailableStock } from '@/utils/product-stock';

const catalogKey = ['event', 'catalog'] as const;
const drawHref = (publicId: string) => `/event/draw/${encodeURIComponent(publicId)}`;

function errorMessage(error: unknown, fallback: string) {
  return isAxiosError(error) ? getApiErrorDetails(error).message : fallback;
}

function UnlockEvent({ onUnlocked }: { onUnlocked: () => void }) {
  const [password, setPassword] = useState('');
  const unlock = useCustomizeMutation({ mutationFn: MutationConfigs.unlockEvent, onSuccess: () => {
    setPassword('');
    onUnlocked();
  } });

  return (
    <form className="mx-auto max-w-sm space-y-5 py-12" onSubmit={(event) => {
      event.preventDefault();
      unlock.mutation(password);
    }}>
      <h1 className="text-3xl font-semibold">Unlock Event Mode</h1>
      <label className="block space-y-2 text-sm font-medium">
        <span>Event password</span>
        <Input type="password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)}
          required minLength={8} maxLength={128} className="h-12" />
      </label>
      {unlock.errorMessage && <p role="alert" className="text-sm text-destructive">{unlock.errorMessage}</p>}
      <Button type="submit" className="h-12 w-full" disabled={unlock.isPending}>Unlock</Button>
    </form>
  );
}

function StartDrawing({ product, refresh }: { product: IProduct; refresh: () => Promise<IProduct | undefined> }) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(1);
  const [method, setMethod] = useState<EventPaymentMethod>('cash');
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [retry, setRetry] = useState<Omit<EventConfirmation, 'pin'> | null>(null);
  const max = Math.min(getAvailableStock(product), Math.floor(2_147_483_647 / product.priceCents));
  const selected = Math.min(quantity, max);
  const total = selected * product.priceCents;

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setPin('');
    let input = retry;
    try {
      if (input) {
        const recovered = (await QueryConfigs.fetchEventDraw()).data.data;
        if (recovered) {
          router.replace(drawHref(recovered.publicId));
          return;
        }
      } else {
        const fresh = await refresh();
        if (!fresh || selected < 1 || selected > getAvailableStock(fresh) || product.priceCents !== fresh.priceCents) {
          setMessage('Stock or price has changed. Check the external payment before continuing.');
          return;
        }
        input = { productId: product.id, quantity: selected, displayedTotalCents: total, paymentMethod: method };
      }
      setRetry(input);
      const result = (await MutationConfigs.confirmEventDraw({ ...input, pin })).data.data;
      if (result) router.replace(drawHref(result.publicId));
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status && status < 500) {
        if (status === 409) setRetry(null);
        setMessage(errorMessage(error, 'The draw could not be recorded.'));
      } else {
        const recovered = await QueryConfigs.fetchEventDraw().then((result) => result.data.data).catch(() => null);
        if (recovered) router.replace(drawHref(recovered.publicId));
        else setMessage(retry || input
          ? 'The sale status is uncertain. Enter the PIN to check and retry the same sale.'
          : 'Inventory could not be checked. Try again when the connection returns.');
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={start} autoComplete="off" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <QuantityStepper value={selected} onDecrease={() => setQuantity(selected - 1)} onIncrease={() => setQuantity(selected + 1)}
          decreaseDisabled={selected <= 1} increaseDisabled={selected >= max}
          disabled={busy || Boolean(retry)} className="h-14 [&_[data-slot=quantity-button]]:size-12" />
        <p className="text-2xl font-semibold tabular-nums">{formatPrice(total, product.currency)}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-2 text-sm font-medium">
          <span>Payment received via</span>
          <select value={method} onChange={(event) => setMethod(event.target.value === 'square' ? 'square' : 'cash')}
            disabled={busy || Boolean(retry)} className="h-12 w-full rounded-md border border-input bg-background px-3">
            <option value="cash">Cash</option>
            <option value="square">Square</option>
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium">
          <span>Staff PIN</span>
          <Input type="text" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}|[0-9]{6}" maxLength={6}
            className="h-12 [-webkit-text-security:disc]" value={pin} onChange={(event) => setPin(event.target.value)} required />
        </label>
      </div>
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      <Button type="submit" className="h-14 w-full text-base" disabled={busy || (!retry && (max < 1 || total < 1))}>
        {busy ? 'preparing draws' : 'Start Drawing'}
      </Button>
    </form>
  );
}

function EventCatalogSkeleton(props: { isDetail: boolean }) {
  if (props.isDetail) {
    return (
      <div role="status" aria-label="Loading event" className="space-y-6">
        <Skeleton className="h-5 w-32 rounded-full" />
        <div className="grid gap-8 md:grid-cols-2">
          <Skeleton className="aspect-square w-full rounded-xl" />
          <div className="space-y-5">
            <Skeleton className="h-10 w-4/5 rounded-xl" />
            <Skeleton className="h-6 w-40 rounded-full" />
            <Skeleton className="h-5 w-28 rounded-full" />
            <Skeleton className="h-12 w-full rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-label="Loading event" className="space-y-7">
      <Skeleton className="h-10 w-64 max-w-full rounded-xl" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="overflow-hidden rounded-xl border border-border/60">
            <Skeleton className="aspect-square w-full rounded-none" />
            <div className="space-y-2 p-4">
              <Skeleton className="h-4 w-3/4 rounded-full" />
              <Skeleton className="h-4 w-1/3 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function EventStorefront({ slug }: { slug?: string }) {
  const catalog = useCustomizeQuery({
    queryKey: catalogKey, queryFn: QueryConfigs.fetchEventCatalog, retry: false, gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const drawing = useCustomizeQuery({
    queryKey: ['event', 'current-draw'], queryFn: () => QueryConfigs.fetchEventDraw(), retry: false, gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const current = drawing.data?.data.data;
  const data = catalog.data?.data.data;

  if (current && !drawing.isFetching && !drawing.isError) {
    return <Button asChild className="h-12"><Link href={drawHref(current.publicId)}>Resume Drawing</Link></Button>;
  }
  if (catalog.error?.response?.status === 401) return <UnlockEvent onUnlocked={() => {
    void catalog.refetch();
    void drawing.refetch();
  }} />;
  if (catalog.isPending) return <EventCatalogSkeleton isDetail={Boolean(slug)} />;
  if (!data || catalog.isError) {
    return <div className="space-y-4">
      <p role="alert">{errorMessage(catalog.error, 'Event Mode is unavailable.')}</p>
      <Button variant="outline" onClick={() => { void catalog.refetch(); void drawing.refetch(); }}>Try again</Button>
    </div>;
  }
  if (slug) {
    const product = data.products.find((item) => item.slug === slug);
    if (!product) return <p>This Kuji set is unavailable. <Link href="/event" className="underline">Back to sets</Link></p>;
    return (
      <div className="space-y-6">
        <Link href="/event" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground">← {data.name}</Link>
        <div className="grid gap-8 md:grid-cols-2">
          <ProductGallery key={product.id} product={product} priority />
          <section className="space-y-5">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{product.name}</h1>
            <p className="text-lg">{formatPrice(product.priceCents, product.currency)} per ticket</p>
            <ProductInventoryStatus product={product} variant="detail" />
            {!drawing.isFetching && !drawing.isError && <StartDrawing key={product.id} product={product} refresh={async () => {
              const result = await catalog.refetch({ throwOnError: true });
              return result.data?.data.data?.products.find((item) => item.id === product.id);
            }} />}
            {drawing.isError && <Button variant="outline" onClick={() => void drawing.refetch()}>Check drawing status</Button>}
          </section>
        </div>
        <KujiPrizesView prizes={product.kujiPrizes} />
      </div>
    );
  }
  return (
    <div className="space-y-7">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{data.name}</h1>
      {data.products.length === 0 && <p>No Kuji sets are available.</p>}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {data.products.map((product) => (
          <li key={product.id}>
            <Link href={`/event/${encodeURIComponent(product.slug)}`} className="block overflow-hidden rounded-xl border border-border/60">
              <div className="relative aspect-square bg-muted">
                <StorefrontImage src={getProductCoverImage(product)?.url} alt={product.name} label={product.name}
                  sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
              </div>
              <div className="space-y-2 p-4">
                <h2 className="text-xl font-semibold">{product.name}</h2>
                <p>{formatPrice(product.priceCents, product.currency)} per ticket</p>
                <ProductInventoryStatus product={product} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
