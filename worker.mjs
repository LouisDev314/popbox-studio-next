import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import openNext, {
  BucketCachePurge,
  DOQueueHandler as OpenNextQueueHandler,
  DOShardedTagCache,
} from './.open-next/worker.js';
import { fetchWithProductImageCache } from './worker-image-cache.mjs';
import { fetchWithStoredImage } from './worker-image-originals.mjs';
import { createRendererIncrementalCache } from './worker-incremental-cache.mjs';
import './worker-pending-pages.mjs';
import { fetchWithImageFallback, handleWorkerRequest } from './worker-preview-policy.mjs';
import { fetchWithRendererRetry } from './worker-renderer-retry.mjs';
import { serveKujiVideo } from './worker-video-range.mjs';

export { BucketCachePurge, DOShardedTagCache };

export class DOQueueHandler extends OpenNextQueueHandler {
  constructor(ctx, env) {
    // Use a loopback binding so queue requests can carry Next's revalidation token.
    super(ctx, { ...env, WORKER_SELF_REFERENCE: ctx.exports.PopBoxRevalidation });
  }
}

export class PopBoxNextRenderer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.renderEnv = {
      ...env,
      NEXT_INC_CACHE_KV: createRendererIncrementalCache(ctx.storage.kv, env.NEXT_INC_CACHE_KV),
    };
  }

  fetch(request) {
    return fetchWithStoredImage(request, this.renderEnv, this.ctx.storage, (imageRequest, env) => (
      fetchWithImageFallback(openNext, imageRequest, env, this.ctx)
    ));
  }
}

const storefront = {
  fetch(request, env, ctx) {
    const video = serveKujiVideo(request, env.ASSETS);
    if (video) {
      return video;
    }
    // One fixed renderer bounds aggregate compute duration on Workers Free.
    return fetchWithProductImageCache(request, env, ctx, () => (
      fetchWithRendererRetry(request, () => env.POPBOX_NEXT_RENDERER.getByName('storefront'))
    ));
  },
};

export class PopBoxRevalidation extends WorkerEntrypoint {
  fetch(request) {
    if (request.method !== 'HEAD' || !request.headers.get('x-prerender-revalidate')) {
      return new Response(null, { status: 404 });
    }

    // The queue calls this entrypoint through a service binding. Next validates the token.
    return storefront.fetch(request, this.env);
  }
}

const worker = {
  fetch(request, env, ctx) {
    return handleWorkerRequest(storefront, request, env, ctx);
  },
};

export default worker;
