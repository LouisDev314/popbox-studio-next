import type { IShippingSettings } from '@/interfaces/shipping';
import { buildCollectionPagePath, type TCollectionPage, type TTagPageGroups } from '@/lib/collection-pages';
import { BRAND_NAME, buildAbsoluteUrl, PROCESSING_DAYS, SUPPORT_EMAIL, TRANSIT_DAYS } from '@/lib/seo';
import { formatPrice } from '@/lib/utils';

type TLlmsTextOptions = {
  collections: TCollectionPage[];
  shipping: IShippingSettings;
  tagPages: TTagPageGroups;
};

function buildLink(name: string, path: string, note?: string) {
  return `- [${name}](${buildAbsoluteUrl(path)})${note ? `: ${note}` : ''}`;
}

function buildPageSection(title: string, pages: TCollectionPage[]) {
  return pages.length > 0
    ? [`## ${title}`, pages.map((page) => buildLink(page.name, buildCollectionPagePath(page.slug))).join('\n')]
    : [];
}

/** The store's facts and main pages as plain text (llmstxt.org), for tools that read sites that way. */
export function buildLlmsText({ collections, shipping, tagPages }: TLlmsTextOptions) {
  const price = (cents: number) => formatPrice(cents, shipping.currency);

  return `${[
    `# ${BRAND_NAME}`,
    `> ${BRAND_NAME} is an online anime store based in Calgary, Alberta. It sells authentic Ichiban Kuji, plush, keychains and anime merchandise, and ships only within Canada.`,
    '## Facts',
    [
      '- Location: Calgary, Alberta, Canada. PopBox Studio is an online store.',
      '- Ships to: every Canadian province and territory. No shipping outside Canada.',
      `- Shipping cost: ${price(shipping.flatShippingCents)} flat. Free from ${price(shipping.calgaryFreeShippingThresholdCents)} in Calgary, ${price(shipping.albertaFreeShippingThresholdCents)} in the rest of Alberta and ${price(shipping.freeShippingThresholdCents)} in the rest of Canada.`,
      `- Delivery time: ${PROCESSING_DAYS.min}–${PROCESSING_DAYS.max} business days to process, then usually ${TRANSIT_DAYS.min}–${TRANSIT_DAYS.max} business days in transit.`,
      '- Returns: all sales are final, unless the wrong item was sent.',
      '- Prices: Canadian dollars (CAD).',
      '- Ichiban Kuji: a prize draw from Japan where every ticket wins a prize. Tickets are bought and revealed online, and the prizes are shipped.',
      `- Contact: ${SUPPORT_EMAIL}`,
    ].join('\n'),
    '## Shop',
    [
      buildLink('All products', '/products'),
      buildLink('Ichiban Kuji', '/products?type=kuji', 'tickets for current prize draws'),
      buildLink('Anime merchandise', '/products?type=standard', 'plush, keychains and character goods'),
      buildLink('Characters, series and brands', '/collections'),
    ].join('\n'),
    ...buildPageSection('Collections', collections),
    ...buildPageSection('Characters', tagPages.characters),
    ...buildPageSection('Series', tagPages.series),
    ...buildPageSection('Brands', tagPages.brands),
    '## Help',
    [
      buildLink('Ichiban Kuji guide', '/ichiban-kuji', 'how tickets, prize tiers and the Last One Prize work'),
      buildLink('FAQ', '/faq'),
      buildLink('Shipping and returns', '/legal/shipping-returns'),
      buildLink('About', '/about'),
      buildLink('Contact', '/contact'),
    ].join('\n'),
  ].join('\n\n')}\n`;
}
