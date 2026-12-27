'use client';

import type { ReactNode } from 'react';
import { KujiPrizesView } from '@/components/product/kuji-prizes-view';
import { ProductActions } from '@/components/product/product-actions';
import { ProductInventoryStatus } from '@/components/product/product-inventory-status';
import { useLiveProduct } from '@/hooks/use-live-product';
import type { IProduct } from '@/interfaces/product';
import { formatPrice } from '@/lib/utils';

interface IKujiPurchasePanelProps {
  assurance?: ReactNode;
  product: IProduct;
  soldOutAlert?: ReactNode;
}

export function KujiPurchasePanel({ assurance, product, soldOutAlert }: IKujiPurchasePanelProps) {
  const liveProduct = useLiveProduct(product);

  return (
    <>
      <div className="mt-5 flex flex-wrap items-baseline gap-2">
        <span className="text-2xl font-semibold text-primary-strong">
          {formatPrice(liveProduct.priceCents, liveProduct.currency)}
        </span>
        <span className="text-sm text-muted-foreground">{liveProduct.currency ?? 'CAD'} per ticket</span>
      </div>
      <ProductInventoryStatus product={liveProduct} variant="detail" />
      <ProductActions assurance={assurance} product={liveProduct} soldOutAlert={soldOutAlert} />
    </>
  );
}

export function LiveKujiPrizes({ product }: { product: IProduct }) {
  return <KujiPrizesView prizes={useLiveProduct(product).kujiPrizes} />;
}
