import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { findPublicCollectionPage } from '@/lib/api/public-collection-pages';
import type { TCollectionPage } from '@/lib/collection-pages';

type CollectionLayoutProps = {
  children: ReactNode;
  params: Promise<{ slug: string }>;
};

export default async function CollectionLayout(props: CollectionLayoutProps) {
  const { slug } = await props.params;
  let collectionPage: TCollectionPage | null;

  try {
    collectionPage = await findPublicCollectionPage(slug);
  } catch {
    return props.children;
  }

  if (!collectionPage) {
    notFound();
  }

  return props.children;
}
