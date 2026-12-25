import 'server-only';

import type { AxiosRequestConfig } from 'axios';
import type {
  IAccountOrderListPage,
  IAccountProfile,
  ICustomerOrderDetail,
  IKujiHistoryPage,
} from '@/interfaces/account';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import { normalizeAccountOrderDetail } from '@/lib/account-order-normalizers';
import { serverApiClient } from '@/lib/api/server-client';

async function readAccountData<T>(path: string, token: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await serverApiClient.get<IBaseApiResponse<T>>(path, {
    ...config,
    headers: { Authorization: `Bearer ${token}` },
    timeout: 15_000,
  });

  return response.data.data;
}

export function getAccountProfileServer(token: string): Promise<IAccountProfile> {
  return readAccountData('/api/v1/account/profile', token);
}

export function getAccountOrdersServer(token: string, cursor?: string): Promise<IAccountOrderListPage> {
  return readAccountData('/api/v1/account/orders', token, { params: { cursor, limit: 20 } });
}

export async function getAccountOrderServer(token: string, publicId: string): Promise<ICustomerOrderDetail> {
  const detail = await readAccountData<unknown>(`/api/v1/account/orders/${encodeURIComponent(publicId)}`, token);
  return normalizeAccountOrderDetail(detail);
}

export function getKujiHistoryServer(token: string, cursor?: string): Promise<IKujiHistoryPage> {
  return readAccountData('/api/v1/account/kuji-history', token, { params: { cursor, limit: 20 } });
}
