import 'server-only';

import axios, { type AxiosError } from 'axios';
import getPublicEnvConfig from '@/configs/public-env';

const proxySecret = process.env.STOREFRONT_PROXY_SECRET?.trim();

/** Calls the backend from the storefront's own server. The secret gives those calls a rate limit of their own. */
export const serverApiClient = axios.create({
  baseURL: getPublicEnvConfig().apiBaseUrl,
  headers: proxySecret ? { 'X-Storefront-Proxy-Secret': proxySecret } : {},
  timeout: 10_000,
});

// Next.js logs an error that escapes a page as it is, so it must not carry the request with the secret.
serverApiClient.interceptors.response.use(undefined, (error: Partial<AxiosError>) => {
  delete error.config;
  delete error.request;
  if (error.response) Object.assign(error.response, { config: undefined, request: undefined });
  return Promise.reject(error);
});
