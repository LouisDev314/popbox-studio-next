import { IProductCard } from './product';

export interface IHomepagePhotos {
  images: { slug: string; url: string }[];
  prizes: { slug: string; prizeCode: string; url: string }[];
}

export interface IHomepageData {
  featured: IProductCard[];
  trendingNow: IProductCard[];
  allProductsPreview: IProductCard[];
}
