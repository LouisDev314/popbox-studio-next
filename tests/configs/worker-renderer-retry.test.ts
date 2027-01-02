import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWithRendererRetry } from '../../worker-renderer-retry.mjs';

const replaced = () => new Error('Durable Object reset because its code was updated.');
const page = (method = 'GET') => new Request('https://www.popboxstudio.com/products', { method });

/** Gives each call the next renderer, so a reused one would show. */
function createRenderers(...results: Array<Error | Response>) {
  const renderers = results.map((result) => ({
    fetch: vi.fn(async () => {
      if (result instanceof Error) throw result;
      return result;
    }),
  }));
  const getRenderer = vi.fn(() => renderers[getRenderer.mock.calls.length - 1]);
  return { getRenderer, renderers };
}

describe('page views during a release', () => {
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it.each(['GET', 'HEAD'])('sends a %s again to the new renderer', async (method) => {
    const { getRenderer, renderers } = createRenderers(replaced(), new Response(null, { status: 200 }));

    await expect(fetchWithRendererRetry(page(method), getRenderer)).resolves.toHaveProperty('status', 200);
    expect(renderers[0].fetch).toHaveBeenCalledTimes(1);
    expect(renderers[1].fetch).toHaveBeenCalledTimes(1);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('never repeats a %s', async (method) => {
    const { getRenderer } = createRenderers(replaced(), new Response());

    await expect(fetchWithRendererRetry(page(method), getRenderer)).rejects.toThrow('code was updated');
    expect(getRenderer).toHaveBeenCalledTimes(1);
  });

  it('tries only once more', async () => {
    const { getRenderer } = createRenderers(replaced(), replaced(), new Response());

    await expect(fetchWithRendererRetry(page(), getRenderer)).rejects.toThrow('code was updated');
    expect(getRenderer).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['another error', new Error('Durable Object exceeded its CPU time limit and was reset.')],
    ['an overloaded renderer', Object.assign(replaced(), { overloaded: true })],
  ])('does not repeat after %s', async (_, error) => {
    const { getRenderer } = createRenderers(error, new Response());

    await expect(fetchWithRendererRetry(page(), getRenderer)).rejects.toBe(error);
    expect(getRenderer).toHaveBeenCalledTimes(1);
  });

  it('passes an error page through unchanged', async () => {
    const { getRenderer } = createRenderers(new Response('error', { status: 500 }), new Response());

    await expect(fetchWithRendererRetry(page(), getRenderer)).resolves.toHaveProperty('status', 500);
    expect(getRenderer).toHaveBeenCalledTimes(1);
  });
});
