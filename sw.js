'use strict';

const CACHE_VERSION = 'fawateerak-ai-v1.0.0';
const CACHE_PREFIX = 'fawateerak-ai-';

const PRECACHE_URLS = [
  './',
  './index.html',
  './admin.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

const BYPASSED_URL_PARTS = [
  'script.google.com',
  'script.googleusercontent.com',
  '/exec'
];

function shouldBypassCache(request, url) {
  if (request.method !== 'GET') {
    return true;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return true;
  }

  if (url.origin !== self.location.origin) {
    return true;
  }

  const href = url.href;
  for (let i = 0; i < BYPASSED_URL_PARTS.length; i += 1) {
    if (href.includes(BYPASSED_URL_PARTS[i])) {
      return true;
    }
  }

  return false;
}

function isNavigationRequest(request) {
  if (request.mode === 'navigate') {
    return true;
  }

  const acceptHeader = request.headers.get('accept') || '';
  return acceptHeader.includes('text/html');
}

async function precacheAssets() {
  const cache = await caches.open(CACHE_VERSION);

  const tasks = PRECACHE_URLS.map(async (entry) => {
    const resolvedUrl = new URL(entry, self.location.href).href;
    const response = await fetch(resolvedUrl, { cache: 'reload' });

    if (!response || !response.ok) {
      throw new Error(`Failed to precache ${entry}: status ${response ? response.status : 'unknown'}`);
    }

    await cache.put(resolvedUrl, response.clone());
    return resolvedUrl;
  });

  await Promise.allSettled(tasks);
}

async function cleanupOldCaches() {
  const cacheNames = await caches.keys();

  const deletions = cacheNames
    .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_VERSION)
    .map((name) => caches.delete(name));

  await Promise.all(deletions);
}

async function handleNavigationRequest(request) {
  let cache;
  try {
    cache = await caches.open(CACHE_VERSION);
    const cachedResponse =
      (await cache.match(request)) ||
      (await cache.match(request, { ignoreSearch: true }));

    if (cachedResponse) {
      return cachedResponse;
    }
  } catch (_err) {
    // Ignore cache read errors and fall through to network
  }

  try {
    const networkResponse = await fetch(request);

    if (networkResponse && networkResponse.status === 200) {
      try {
        const targetCache = cache || (await caches.open(CACHE_VERSION));
        await targetCache.put(request, networkResponse.clone());
      } catch (_err) {
        // Ignore cache write errors
      }
    }

    if (networkResponse && networkResponse.ok) {
      return networkResponse;
    }
  } catch (_err) {
    // Network failed; proceed to offline fallback
  }

  try {
    const targetCache = cache || (await caches.open(CACHE_VERSION));
    const fallbackUrl = new URL('./index.html', self.location.href).href;
    const rootUrl = new URL('./', self.location.href).href;
    const fallbackResponse =
      (await targetCache.match(fallbackUrl)) ||
      (await targetCache.match('./index.html')) ||
      (await targetCache.match(rootUrl)) ||
      (await targetCache.match('./'));

    if (fallbackResponse) {
      return fallbackResponse;
    }
  } catch (_err) {
    // Ignore fallback cache read errors
  }

  return new Response(
    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>فاتورتك AI — غير متصل</title></head><body style="background:#0f0f0f;color:#d4af37;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;padding:24px;"><div><h1>لا يوجد اتصال بالإنترنت</h1><p>يرجى التحقق من الشبكة والمحاولة مرة أخرى.</p></div></body></html>',
    {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    }
  );
}

async function handleStaticAssetRequest(request) {
  let cache;
  try {
    cache = await caches.open(CACHE_VERSION);
    const cachedResponse = await cache.match(request);

    if (cachedResponse) {
      return cachedResponse;
    }
  } catch (_err) {
    // Ignore cache read errors and fall through to network
  }

  try {
    const networkResponse = await fetch(request);

    if (networkResponse && networkResponse.status === 200) {
      try {
        const targetCache = cache || (await caches.open(CACHE_VERSION));
        await targetCache.put(request, networkResponse.clone());
      } catch (_err) {
        // Ignore cache write errors
      }
    }

    return networkResponse;
  } catch (_err) {
    try {
      const targetCache = cache || (await caches.open(CACHE_VERSION));
      const fallbackMatch = await targetCache.match(request);
      if (fallbackMatch) {
        return fallbackMatch;
      }
    } catch (_cacheErr) {
      // Ignore secondary cache read errors
    }

    return new Response('', {
      status: 503,
      statusText: 'Offline'
    });
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheAssets().then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    cleanupOldCaches().then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  let url;
  try {
    url = new URL(request.url);
  } catch (_err) {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') {
    return;
  }

  if (shouldBypassCache(request, url)) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
    );
    return;
  }

  if (isNavigationRequest(request)) {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  event.respondWith(handleStaticAssetRequest(request));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
