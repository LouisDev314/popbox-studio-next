import { expect, it, vi } from 'vitest';
import { openPages } from '../../scripts/warm-store.mjs';

it('opens pages one at a time', async () => {
  let open = 0;
  let mostOpen = 0;
  const openPage = vi.fn(async () => {
    open += 1;
    mostOpen = Math.max(mostOpen, open);
    await new Promise((resolve) => setTimeout(resolve, 1));
    open -= 1;
  });

  await expect(openPages(['/a', '/b', '/c'], openPage, 0)).resolves.toEqual([]);
  expect(openPage.mock.calls).toEqual([['/a'], ['/b'], ['/c']]);
  expect(mostOpen).toBe(1);
});

it('tries a failed page again and reports only those that fail twice', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const attempts: string[] = [];
  const openPage = async (url: string) => {
    attempts.push(url);
    if (url === '/down' || (url === '/slow' && attempts.filter((page) => page === url).length === 1)) {
      throw new Error('timeout');
    }
  };

  await expect(openPages(['/slow', '/ok', '/down'], openPage, 0)).resolves.toEqual(['/down']);
  expect(attempts).toEqual(['/slow', '/ok', '/down', '/slow', '/down']);
});
