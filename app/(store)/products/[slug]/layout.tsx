import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import {
  getPublicProductBySlug,
  getPublicShippingSettings,
  isPublicApiNotFoundError,
} from '@/lib/api/public-storefront';

type ProductDetailLayoutProps = {
  children: ReactNode;
  params: Promise<{ slug: string }>;
};

export default async function ProductDetailLayout(props: ProductDetailLayoutProps) {
  const { slug } = await props.params;
  // The page reads this same request later. Starting it now means it doesn't wait for the product.
  void getPublicShippingSettings().catch(() => undefined);

  try {
    await getPublicProductBySlug(slug);
  } catch (error) {
    // The page shows its own message for any other failure.
    if (isPublicApiNotFoundError(error)) notFound();
  }

  return props.children;
}
