import type {
  IAccountKujiResult,
  IAccountKujiResultCollection,
  ICustomerOrderDetail,
  ICustomerPrize,
} from '@/interfaces/account';
import { isRecord } from '@/utils/is-record';

type UnknownRecord = Record<string, unknown>;

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function normalizePrize(value: unknown): ICustomerPrize | null {
  if (!isRecord(value)) return null;
  if (typeof value.prizeCode !== 'string' || typeof value.name !== 'string' || typeof value.prizeTier !== 'string') {
    return null;
  }

  return {
    prizeCode: value.prizeCode,
    name: value.name,
    description: nullableString(value.description),
    imageUrl: nullableString(value.imageUrl),
    prizeTier: value.prizeTier,
  };
}

function hasOpaqueResultId(value: unknown): value is UnknownRecord & { id: string } {
  return isRecord(value) && typeof value.id === 'string' && value.id.trim().length > 0;
}

export function normalizeAccountKujiResult(value: unknown): IAccountKujiResult | null {
  if (!hasOpaqueResultId(value)) return null;

  const revealedAt = nullableString(value.revealedAt);

  return {
    id: value.id,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
    revealedAt,
    voidedAt: nullableString(value.voidedAt),
    voidReason: nullableString(value.voidReason),
    prize: revealedAt ? normalizePrize(value.prize) : null,
  };
}

export function isAccountKujiResult(
  value: IAccountKujiResult | null | undefined,
): value is IAccountKujiResult {
  return Boolean(value && typeof value.id === 'string' && value.id.trim().length > 0);
}

export function normalizeAccountKujiResults(value: unknown): IAccountKujiResult[] {
  if (!Array.isArray(value)) return [];

  return value
    .map(normalizeAccountKujiResult)
    .filter(isAccountKujiResult);
}

export function normalizeAccountKujiResultCollection(value: unknown): IAccountKujiResultCollection {
  if (!isRecord(value)) return { results: [] };

  return { results: normalizeAccountKujiResults(value.results) };
}

export function normalizeAccountOrderDetail(value: unknown): ICustomerOrderDetail {
  const detail = (isRecord(value) ? value : {}) as UnknownRecord & Partial<ICustomerOrderDetail>;
  const items = Array.isArray(detail.items) ? detail.items.filter(isRecord).map((item) => {
    return {
      ...item,
      variantId: nullableString(item.variantId),
      variantName: nullableString(item.variantName),
      variantSku: nullableString(item.variantSku),
      kujiResults: normalizeAccountKujiResults(item.kujiResults),
    };
  }) : [];

  return {
    ...detail,
    items,
  } as ICustomerOrderDetail;
}
