// A release replaces the renderer at once and cuts off the pages it was loading. Cloudflare retries
// only requests that never reached the renderer, so the ones it was working on need one more try here.
const replacedRenderer = /^Durable Object reset because its code was updated/;

/** Sends a page view once more when its renderer was replaced. Anything that can change data is never repeated. */
export async function fetchWithRendererRetry(request, getRenderer) {
  try {
    return await getRenderer().fetch(request);
  } catch (error) {
    const isPageView = request.method === 'GET' || request.method === 'HEAD';
    if (!isPageView || error?.overloaded || !replacedRenderer.test(error?.message)) {
      throw error;
    }
    console.warn('Page view retried after its renderer was replaced.');
    // The first stub stays broken after the reset, so this needs a new one.
    return getRenderer().fetch(request);
  }
}
