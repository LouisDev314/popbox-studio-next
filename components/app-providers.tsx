'use client';

import { type ReactNode } from 'react';
import { ReactQueryProvider } from '@/components/react-query-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { RouteScrollManager } from '@/components/navigation/route-scroll-manager';

interface IAppProvidersProps {
  children: ReactNode;
}

export function AppProviders(props: IAppProvidersProps) {
  return (
    <ThemeProvider
      attribute="class"
      // The store only has a light palette, so it must not follow the device's dark mode.
      forcedTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      <ReactQueryProvider>
        <RouteScrollManager />
        {props.children}
      </ReactQueryProvider>
    </ThemeProvider>
  );
}
