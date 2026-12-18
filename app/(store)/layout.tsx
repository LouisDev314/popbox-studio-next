import { type ReactNode } from 'react';
import { StorefrontShell } from '@/components/layout/storefront-shell';

interface IStoreLayoutProps {
  children: ReactNode;
}

export default function StoreLayout(props: IStoreLayoutProps) {
  return <StorefrontShell>{props.children}</StorefrontShell>;
}
