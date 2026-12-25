import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import httpClient from '@/api/http-client';
import { IBaseApiResponse } from '@/interfaces/api-response';

/** A photo from a phone on a slow connection takes far longer than the default request timeout. */
export const IMAGE_UPLOAD_TIMEOUT_MS = 120_000;

export type AdminProductKujiPrizeImageUploadResponse = {
  imageUrl: string;
};

export async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') {
    return {};
  }

  // Loaded on demand: the store shares the request definitions that import this file.
  const { getAdminAccessToken } = await import('@/lib/auth/admin-session-client');

  return {
    Authorization: `Bearer ${await getAdminAccessToken()}`,
  };
}

export async function withAdminAuth(
  config: AxiosRequestConfig = {},
): Promise<AxiosRequestConfig> {
  const headers = await getAdminAuthHeaders();

  return {
    ...config,
    headers: {
      ...(config.headers ?? {}),
      ...headers,
    },
  };
}

export async function uploadAdminProductKujiPrizeImage(
  productId: string,
  file: File,
): Promise<AxiosResponse<IBaseApiResponse<AdminProductKujiPrizeImageUploadResponse>>> {
  const formData = new FormData();
  formData.append('file', file);

  return httpClient.post(
    `/api/v1/admin/products/${productId}/kuji-prizes/upload-image`,
    formData,
    await withAdminAuth({ timeout: IMAGE_UPLOAD_TIMEOUT_MS }),
  );
}
