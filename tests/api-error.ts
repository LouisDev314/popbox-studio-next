import { AxiosError, AxiosHeaders } from 'axios';

/** An Axios error with the backend's envelope, e.g. createApiError(409, 'KUJI_PRIZE_CODE_EXISTS', '…'). */
export function createApiError(
  status: number,
  code: string | null,
  message: string,
  extra: Record<string, unknown> = {},
): AxiosError {
  const config = { headers: new AxiosHeaders() };

  return new AxiosError(message, undefined, config, undefined, {
    data: { code: status, success: false, message, errors: { ...(code ? { code } : {}), ...extra } },
    status,
    statusText: 'Error',
    headers: {},
    config,
  });
}
