// Network first, falling back to the saved copy when offline
const CACHE = "kb-v2";
self.addEventListener("install", (e) => {
  self.skipWaiting();
  // save the page, its built files and the latest score on the first visit
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    const html = await (await fetch("/")).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await c.addAll(["/", "/api/matches/demo/state", "/manifest.json", "/favicon.svg", ...assets]);
  }));
});
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // never save anything that belongs to one user
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.endsWith("/me")) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreVary: true }).then((r) => r || (e.request.mode === "navigate" ? caches.match("/") : Response.error())))
  );
});
self.addEventListener("push", (e) => {
  const { title, body } = e.data.json();
  e.waitUntil(self.registration.showNotification(title, { body, icon: "/favicon.svg", tag: "wicket" }));
});
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(clients.openWindow("/")); });
