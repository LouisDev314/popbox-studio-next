// The backend gives every single-variant product a variant with this name; it means nothing to shoppers.
const PLACEHOLDER_VARIANT_NAME = 'default';

/** The variant name worth showing to a shopper, or null when the product has no real choice. */
export function getVariantDisplayName(name: string | null | undefined): string | null {
  const trimmedName = name?.trim();
  return trimmedName && trimmedName.toLowerCase() !== PLACEHOLDER_VARIANT_NAME ? trimmedName : null;
}
