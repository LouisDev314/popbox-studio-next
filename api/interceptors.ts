import {
  AxiosError,
  AxiosInstance,
  AxiosResponse,
  HttpStatusCode,
} from 'axios';
import { type IBaseApiResponse } from '@/interfaces/api-response';
import { isBaseApiResponse } from '@/utils/api-errors';

type RetriableAdminRequestConfig = AxiosError['config'] & {
  _adminAuthRetried?: boolean;
};

function isAdminApiRequest(url: string | undefined): boolean {
  return Boolean(url && /^\/api\/v1\/admin(?:\/|$)/.test(url));
}

const STOREFRONT_DATA_PATH = /^\/api\/v1\/admin\/(?:products|collections|tags|legal|settings)(?:\/|$)/;

/** Shoppers may be shown saved copies of store data, so a successful admin change clears them. */
function clearStorefrontCacheAfterChange(axios: AxiosInstance, { config }: AxiosResponse) {
  if (config.method === 'get' || !STOREFRONT_DATA_PATH.test(config.url ?? '')) {
    return;
  }

  // The change is already saved. If this fails, the copies still refresh by themselves.
  void axios.post('/api/v1/admin/storefront-cache', null, {
    headers: { Authorization: config.headers.get('Authorization') },
  }).catch(() => undefined);
}

function normalizeParams(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  );
}

function createFallbackResponse(error: AxiosError): IBaseApiResponse<null> {
  return {
    status: 'error',
    code: (error.response?.status ?? HttpStatusCode.InternalServerError) as HttpStatusCode,
    success: false,
    // A gateway's error page says nothing useful to a person, so each screen shows its own message.
    message: '',
    data: null,
  };
}

export const responseInterceptor = (axios: AxiosInstance) => {
  axios.interceptors.response.use(
    (response) => {
      clearStorefrontCacheAfterChange(axios, response);
      return response;
    },
    async (error: AxiosError) => {
      if (error.response && !isBaseApiResponse(error.response.data)) {
        error.response.data = createFallbackResponse(error);
      }

      const status = error.response?.status;
      const config = error.config as RetriableAdminRequestConfig;

      if (!isAdminApiRequest(config?.url) || (status !== 401 && status !== 403)) {
        return Promise.reject(error);
      }

      // Loaded on demand: store requests go through here too and never need the admin session.
      const { getAdminAccessToken, notifyAdminAuthFailure } = await import('@/lib/auth/admin-session-client');

      if (status === 401 && !config._adminAuthRetried) {
        config._adminAuthRetried = true;

        try {
          const accessToken = await getAdminAccessToken(true);
          config.headers.set('Authorization', `Bearer ${accessToken}`);
          return await axios.request(config);
        } catch {
          return Promise.reject(error);
        }
      }

      notifyAdminAuthFailure(status === 401 ? 'unauthenticated' : 'forbidden');

      return Promise.reject(error);
    },
  );
};

export const requestInterceptor = (axios: AxiosInstance) => {
  axios.interceptors.request.use(async (config) => {
    config.params = normalizeParams(config.params);
    return config;
  });
};
