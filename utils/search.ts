// Mirrors the backend's query rule (src/constants/search.ts) so a short query is answered instantly
// instead of with a 400. The backend validates again.
export const SEARCH_QUERY_MIN_LENGTH = 3;
export const SEARCH_QUERY_TOO_SHORT_MESSAGE = `Enter at least ${SEARCH_QUERY_MIN_LENGTH} characters to search.`;

export const AUTOCOMPLETE_DEBOUNCE_MS = 300;
export const AUTOCOMPLETE_SUGGESTION_LIMIT = 5;

// empty: show the default search state; too_short: ask for more characters; ready: search.
export type TSearchQueryState = 'empty' | 'too_short' | 'ready';

export function getSearchQueryState(query: string): TSearchQueryState {
  const length = query.trim().length;

  if (length === 0) {
    return 'empty';
  }

  return length < SEARCH_QUERY_MIN_LENGTH ? 'too_short' : 'ready';
}
