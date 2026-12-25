import { beforeEach, expect, it, vi } from 'vitest';
import httpClient from '@/api/http-client';
import MutationConfigs from '@/configs/api/mutation-config';
import { uploadAdminProductKujiPrizeImage } from '@/lib/api/admin-client';

vi.mock('@/lib/auth/admin-session-client', () => ({ getAdminAccessToken: async () => 'test-token' }));

beforeEach(() => {
  vi.spyOn(httpClient, 'post').mockResolvedValue({ data: {} });
});

it.each([
  ['product', () => MutationConfigs.uploadAdminProductImage({ productId: 'product-1', formData: new FormData() })],
  ['prize', () => uploadAdminProductKujiPrizeImage('product-1', new File(['image'], 'prize.webp'))],
])('gives a %s image two minutes to upload', async (_name, upload) => {
  await upload();

  expect(httpClient.post).toHaveBeenCalledWith(expect.any(String), expect.any(FormData), {
    headers: { Authorization: 'Bearer test-token' },
    timeout: 120_000,
  });
});
