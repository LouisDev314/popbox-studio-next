'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { AdminLoadError } from '@/components/admin/admin-load-error';
import { AdminListSkeleton } from '@/components/admin/admin-skeletons';
import QueryConfigs from '@/configs/api/query-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import type {
  IAdminOverview,
  IOverviewList,
  IOverviewOrder,
  IOverviewSales,
  IOverviewStockItem,
} from '@/interfaces/overview';
import { adminOverviewKey } from '@/lib/admin-query-keys';
import { cn, formatPrice } from '@/lib/utils';
import { buildAdminOrderPath } from '@/utils/admin-order';

const CARD_CLASS_NAME = 'rounded-3xl border border-[#e4dccf] bg-white p-5 shadow-[0_18px_44px_-40px_rgba(17,24,39,0.45)]';
const STOCK_HREF = '/admin/products?status=active&sort=inventory_asc';

const formatOrderCount = (count: number) => `${count} ${count === 1 ? 'order' : 'orders'}`;

const formatPaidDate = (paidAt: string) => new Date(paidAt).toLocaleDateString('en-CA', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function SalesCard(props: { currency: string; sales: IOverviewSales; title: string }) {
  const { event, online } = props.sales;
  const channels = [{ label: 'Website', ...online }, { label: 'Events', ...event }];

  return (
    <section aria-label={props.title} className={CARD_CLASS_NAME}>
      <h2 className="text-sm font-medium text-[#6b7280]">{props.title}</h2>
      <p className="mt-2 text-4xl font-bold tracking-tight text-[#111827] tabular-nums">
        {formatPrice(online.netCents + event.netCents, props.currency)}
      </p>
      <dl className="mt-5 space-y-2 text-sm">
        {channels.map((channel) => (
          <div key={channel.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-[#6b7280]">{channel.label}</dt>
            <dd className="text-right text-[#6b7280] tabular-nums">
              {formatOrderCount(channel.orderCount)}
              <span className="ml-3 font-semibold text-[#111827]">{formatPrice(channel.netCents, props.currency)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ListCard<Item>(props: {
  className?: string;
  description: string;
  emptyText: string;
  href: string;
  linkLabel: string;
  list: IOverviewList<Item>;
  renderItem: (item: Item) => ReactNode;
  title: string;
}) {
  const { count, items } = props.list;

  return (
    <section aria-label={props.title} className={cn(CARD_CLASS_NAME, props.className)}>
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
          {props.title} <span className="font-normal text-[#6b7280] tabular-nums">{count}</span>
        </h2>
        <Link
          href={props.href}
          className="shrink-0 py-1 text-sm font-medium text-[#475467] underline underline-offset-4 hover:text-[#111827]"
        >
          {props.linkLabel}
        </Link>
      </div>
      <p className="mt-1 text-sm text-[#6b7280]">{props.description}</p>
      {items.length ? (
        <ul className="-mx-3 mt-3">{items.map(props.renderItem)}</ul>
      ) : (
        <p className="mt-5 text-sm text-[#111827]">{props.emptyText}</p>
      )}
      {count > items.length ? (
        <p className="mt-3 text-sm text-[#6b7280]">Showing {items.length} of {count}.</p>
      ) : null}
    </section>
  );
}

function ListRow(props: { detail?: string; href: string; title: string; value: string }) {
  return (
    <li>
      <Link
        href={props.href}
        className="flex items-start justify-between gap-4 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-[#fcf8f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0">
          <span className="block font-medium text-pretty break-words text-[#111827]">{props.title}</span>
          {props.detail ? <span className="mt-0.5 block text-pretty text-[#6b7280]">{props.detail}</span> : null}
        </span>
        <span className="shrink-0 font-semibold text-[#111827] tabular-nums">{props.value}</span>
      </Link>
    </li>
  );
}

function OrderRow({ order }: { order: IOverviewOrder }) {
  const detail = [
    order.publicId,
    order.paidAt ? `Paid ${formatPaidDate(order.paidAt)}` : null,
    order.status === 'packed' ? 'Packed' : null,
    order.shippingAddressReviewRequired ? 'Address needs review' : null,
    order.attentionMessage,
  ].filter(Boolean).join(' · ');

  return (
    <ListRow
      detail={detail}
      href={buildAdminOrderPath(order.id)}
      title={order.customerName ?? 'Guest'}
      value={formatPrice(order.totalCents, order.currency)}
    />
  );
}

function StockRow({ item }: { item: IOverviewStockItem }) {
  const unit = item.productType === 'kuji' ? (item.available === 1 ? 'ticket left' : 'tickets left') : 'left';

  return (
    <ListRow
      detail={item.variantName ?? undefined}
      href={`/admin/products/${item.productId}`}
      title={item.name}
      value={item.available > 0 ? `${item.available} ${unit}` : 'Sold out'}
    />
  );
}

const renderOrder = (order: IOverviewOrder) => <OrderRow key={order.id} order={order} />;
const renderStockItem = (item: IOverviewStockItem) => (
  <StockRow key={`${item.productId}-${item.variantName ?? ''}`} item={item} />
);

function OverviewContent({ overview }: { overview: IAdminOverview }) {
  return (
    <div className="space-y-5">
      <div>
        <div className="grid gap-5 sm:grid-cols-2">
          <SalesCard currency={overview.currency} sales={overview.sales.last7Days} title="Last 7 days" />
          <SalesCard currency={overview.currency} sales={overview.sales.last30Days} title="Last 30 days" />
        </div>
        <p className="mt-3 text-sm text-[#6b7280]">Sales after refunds, including shipping and tax.</p>
      </div>

      {overview.ordersNeedingAttention.count > 0 ? (
        <ListCard
          className="border-[#f6cdb8] bg-[#fff8f4]"
          description="Paid orders with a problem to sort out before shipping."
          emptyText=""
          href="/admin/orders?status=paid_needs_attention"
          linkLabel="See all"
          list={overview.ordersNeedingAttention}
          renderItem={renderOrder}
          title="Needs attention"
        />
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <ListCard
          description="Paid website orders that haven’t shipped, oldest first."
          emptyText="Everything has shipped."
          href="/admin/orders"
          linkLabel="All orders"
          list={overview.ordersToShip}
          renderItem={renderOrder}
          title="Waiting to ship"
        />
        <div className="space-y-5">
          <ListCard
            description="Kuji with 10 or fewer tickets, and items at their low-stock number."
            emptyText="Nothing is running low."
            href={STOCK_HREF}
            linkLabel="All stock"
            list={overview.lowStock}
            renderItem={renderStockItem}
            title="Running low"
          />
          <ListCard
            description="Still on the store, but nobody can buy them."
            emptyText="Nothing is sold out."
            href={STOCK_HREF}
            linkLabel="All stock"
            list={overview.soldOut}
            renderItem={renderStockItem}
            title="Sold out"
          />
        </div>
      </div>
    </div>
  );
}

export default function AdminOverviewPage() {
  const query = useCustomizeQuery<IAdminOverview>({
    queryKey: adminOverviewKey,
    queryFn: QueryConfigs.fetchAdminOverview,
    staleTime: 0,
  });
  const overview = query.data?.data.data;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight text-[#111827]">Overview</h1>
      {overview ? (
        <OverviewContent overview={overview} />
      ) : query.isPending ? (
        <AdminListSkeleton label="Loading overview" />
      ) : (
        <AdminLoadError
          isRetrying={query.isFetching}
          message="The overview could not be loaded."
          onRetry={() => void query.refetch()}
        />
      )}
    </div>
  );
}
