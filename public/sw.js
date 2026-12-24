/*
 * Service worker: makes the app installable and keeps it opening on a bad
 * connection. It deliberately caches ONLY static assets. Orders, bills and
 * every API response always go to the network - a stale bill is worse than an
 * error message.
 *
 * One exception: the booth sell screen (/event/<id>) keeps a copy of its last
 * page so a reload with no signal still opens it and offline selling can go on.
 * The copy is only used when the network fails, expires after 12 hours, and is
 * wiped as soon as anyone opens /login (which is where logging out lands).
 */
const VERSION = "v1";
const STATIC = `pos-static-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const BOOTH = "pos-booth-pages";
const BOOTH_MAX_AGE_MS = 12 * 3600 * 1000;
// A booth id is any id-like segment (cuid, uuid, ...); the fixed pages under /event are not booths.
const isBoothPage = (p) => /^\/event\/(?!(?:manage|reports|pick)(?:\/|$))[A-Za-z0-9_-]+\/?$/.test(p);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.add(OFFLINE_URL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("pos-static-") && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Hashed build assets never change: cache-first.
  if (url.pathname.startsWith("/_next/static/") || /\.(woff2?|png|svg|ico)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  // Page loads: always network; only if it fails show the friendly offline page.
  if (req.mode === "navigate") {
    if (url.pathname === "/login") event.waitUntil(caches.delete(BOOTH));
    if (isBoothPage(url.pathname)) {
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (res.ok && !res.redirected) {
              const copy = res.clone();
              event.waitUntil(caches.open(BOOTH).then((c) => c.put(url.pathname, copy)));
            }
            return res;
          })
          .catch(async () => {
            const hit = await (await caches.open(BOOTH)).match(url.pathname);
            const stamp = hit ? Date.parse(hit.headers.get("date") || "") : NaN;
            if (hit && (isNaN(stamp) || Date.now() - stamp < BOOTH_MAX_AGE_MS)) return hit;
            return caches.match(OFFLINE_URL);
          }),
      );
      return;
    }
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
  }
});

// Kitchen / bar notifications (web push): shown even when the screen is off or the app is closed.
// silent:false asks for the device's normal notification sound (iOS uses its own sound; the silent switch, Focus and the app's Sounds setting still apply).
// Every push has its own tag (see src/lib/push.ts), so a new one never replaces an unread older one silently.
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { /* plain text */ }
  event.waitUntil(self.registration.showNotification(d.title || "ออเดอร์ใหม่", {
    body: d.body || "", tag: d.tag, renotify: true, silent: false, requireInteraction: false, icon: "/icon-v2-192.png", badge: "/icon-v2-192.png",
    vibrate: [200, 100, 200], data: { url: d.url || "/shop/kitchen" },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/shop/kitchen";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
    const hit = all.find((c) => c.url.includes("/shop/kitchen"));
    return hit ? hit.focus() : self.clients.openWindow(url);
  }));
});
