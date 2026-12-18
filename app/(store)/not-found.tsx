import { StoreNotFound } from '@/components/store/store-not-found';

// Catches notFound() from store pages (a removed product, an unknown collection) inside the store layout.
export default function StoreNotFoundPage() {
  return <StoreNotFound />;
}
