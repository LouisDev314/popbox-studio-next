'use client';

import type { ReactNode } from 'react';
import type { ITag, productType } from '@/interfaces/product';
import { FilterPanelContent } from '@/components/product/filter-panel-content';

interface IProductFilterSidebarProps {
  availableTags: ITag[];
  children?: ReactNode;
  selectedTags: string[];
  selectedType?: productType;
  onClearAll: () => void;
  onTagToggle: (tagSlug: string) => void;
  onTypeChange: (value: string) => void;
}

export function ProductFilterSidebar(props: IProductFilterSidebarProps) {
  return (
    // Scrolls with the page, with no inner scroll box, so every option is reachable by scrolling the page.
    <aside>
      <FilterPanelContent {...props} variant="sidebar" />
    </aside>
  );
}
