'use client';

import { type FormEvent } from 'react';
import { ArrowUpRight, ChevronRight, CircleX, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { type IProductSuggestion } from '@/interfaces/product';
import { formatPrice } from '@/lib/utils';

interface IMobileSearchQuickLink {
  href?: string;
  label: string;
  query?: string;
}

interface IMobileSearchPanelProps {
  autocompleteSuggestions: IProductSuggestion[];
  // Products the full search returns for the typed query; undefined until the API answers.
  autocompleteTotalCount?: number;
  isAutocompleteError: boolean;
  isAutocompletePending: boolean;
  onNavigate: (href: string) => void;
  onSeeAllResults: () => void;
  onSearchQueryChange: (value: string) => void;
  onSearchSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSuggestionSelect: (suggestion: IProductSuggestion) => void;
  searchInputId: string;
  searchQuery: string;
  setSearchQuery: (searchQuery: string) => void;
}

const MOBILE_SEARCH_QUICK_LINKS: IMobileSearchQuickLink[] = [
  {
    label: 'Shop all products',
    href: '/products',
  },
  {
    label: 'Ichiban Kuji',
    href: '/products?type=kuji',
  },
  {
    label: 'One Piece',
    query: 'One Piece',
  },
  {
    label: 'Dragon Ball',
    query: 'Dragon Ball',
  },
];

function formatResultCount(count: number) {
  return `${count} ${count === 1 ? 'result' : 'results'}`;
}

export function MobileSearchPanel(props: IMobileSearchPanelProps) {
  const autocompleteSuggestions = props.autocompleteSuggestions;
  const autocompleteTotalCount = props.autocompleteTotalCount;
  const isAutocompleteError = props.isAutocompleteError;
  const isAutocompletePending = props.isAutocompletePending;
  const onNavigate = props.onNavigate;
  const onSearchQueryChange = props.onSearchQueryChange;
  const onSearchSubmit = props.onSearchSubmit;
  const onSuggestionSelect = props.onSuggestionSelect;
  const searchInputId = props.searchInputId;
  const searchQuery = props.searchQuery;
  const trimmedQuery = searchQuery.trim();
  const resultCount = autocompleteTotalCount ?? autocompleteSuggestions.length;
  const hasResultCount = !isAutocompletePending && !isAutocompleteError;

  const handleQuickLinkSelect = (quickLink: IMobileSearchQuickLink) => {
    if (quickLink.href) {
      onNavigate(quickLink.href);
      return;
    }

    if (quickLink.query) {
      onNavigate(`/search/results?q=${encodeURIComponent(quickLink.query)}`);
    }
  };

  return (
    <div className="overflow-hidden rounded-none border-x-0 border-t-0 border border-border/70 bg-background shadow-[0_32px_70px_-38px_hsl(var(--foreground)/0.55)]">
      <div className="container mx-auto max-w-4xl">
        <div className="border-b border-border/60 px-4 py-4 md:py-6 md:px-8">
          <form className="min-w-0 flex-1" onSubmit={onSearchSubmit}>
            <div className="flex items-center rounded-[22px] border border-border/70 bg-muted/50 px-3 shadow-inner">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <Input
                id={searchInputId}
                autoComplete="off"
                autoCorrect="off"
                enterKeyHint="search"
                placeholder="Search figures, kuji, or series..."
                value={searchQuery}
                className="h-12 border-0 bg-transparent px-3 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                onChange={(event) => onSearchQueryChange(event.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  onClick={() => props.setSearchQuery('')}
                >
                  <CircleX className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </form>
        </div>

        <div className="max-h-[calc(100dvh-8rem)] overflow-y-auto px-4 py-4 md:px-8 mb-4">
          {!trimmedQuery ? (
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground ml-2">
                Quick Picks
              </p>

              <div className="space-y-2 mb-4">
                {MOBILE_SEARCH_QUICK_LINKS.map((quickLink) => (
                  <button
                    key={quickLink.label}
                    type="button"
                    className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-muted-foreground transition-colors duration-200 hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                    onClick={() => handleQuickLinkSelect(quickLink)}
                  >
                    <span className="min-w-0 text-sm font-medium leading-snug break-words">{quickLink.label}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground ml-2">
                  Suggestions
                  </p>
                </div>
                <p
                  className="mr-2 text-xs text-muted-foreground empty:hidden"
                  aria-live="polite"
                  data-testid="search-suggestions-count"
                >
                  {hasResultCount ? formatResultCount(resultCount) : null}
                </p>
              </div>

              {isAutocompletePending ? (
                <div className="space-y-2 mb-8" role="status" aria-label="Searching">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div
                      key={index}
                      className="flex items-center gap-3 rounded-3xl border border-border/70 bg-background/88 px-2 py-2"
                    >
                      <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-3.5 w-3/4 rounded-full" />
                        <Skeleton className="h-3.5 w-16 rounded-full" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : autocompleteSuggestions.length > 0 ? (
                <div className="space-y-2 mb-8">
                  {autocompleteSuggestions.map((suggestion) => (
                    <button
                      key={suggestion.id}
                      type="button"
                      className="flex w-full items-center gap-3 rounded-3xl border border-border/70 bg-background/88 px-2 py-2 text-left shadow-[0_18px_40px_-34px_hsl(var(--foreground)/0.22)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-muted/55 hover:shadow-[0_20px_44px_-30px_hsl(var(--foreground)/0.32)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                      onClick={() => onSuggestionSelect(suggestion)}
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-muted/40">
                        <StorefrontImage
                          src={suggestion.thumbnailUrl}
                          alt={suggestion.name}
                          label={suggestion.name}
                          sizes="56px"
                          fallbackClassName="px-2 py-1 text-[10px]"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-sm font-semibold text-foreground">{suggestion.name}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {formatPrice(suggestion.priceCents, suggestion.currency)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}

                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-sm font-medium text-foreground transition-colors duration-200 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                    onClick={props.onSeeAllResults}
                  >
                    <span className="min-w-0 break-words">
                      See all {hasResultCount ? `${formatResultCount(resultCount)} ` : 'results '}for “{trimmedQuery}”
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </div>
              ) : null}

              {!isAutocompletePending && autocompleteSuggestions.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border/80 bg-muted/20 px-4 py-5">
                  <p className="text-sm font-medium text-foreground">
                    {isAutocompleteError ? 'Suggestions are unavailable right now.' : `No products match “${trimmedQuery}”.`}
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {isAutocompleteError
                      ? 'Press Enter to search all products instead.'
                      : 'Try a shorter or different word, or browse all products.'}
                  </p>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
