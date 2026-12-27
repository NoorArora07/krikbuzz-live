// Network first, falling back to the saved copy when offline
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open("kb-v1").then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("/")))
  );
});
self.addEventListener("install", (e) => e.waitUntil(caches.open("kb-v1").then((c) => c.addAll(["/", "/api/matches/demo/state"]))));
