import QueryConfigs from '@/configs/api/query-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import type { IProduct } from '@/interfaces/product';

const LIVE_PRODUCT_STALE_MS = 30 * 1000;

/** The product page may be a saved copy, so stock and prices switch to the live product once it arrives. */
export function useLiveProduct(product: IProduct): IProduct {
  const { data } = useCustomizeQuery<IProduct>({
    queryKey: ['products', 'detail', product.slug],
    queryFn: () => QueryConfigs.fetchProduct(product.slug),
    retry: 1,
    staleTime: LIVE_PRODUCT_STALE_MS,
  });
  const liveProduct = data?.data.data;

  return liveProduct?.id === product.id ? liveProduct : product;
}
