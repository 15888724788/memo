/* 记忆便签 Service Worker
   目标：断网也能打开，更新能及时生效。
   策略：页面走 network-first（联网时永远最新，断网回落缓存）；
        图标等静态资源走 cache-first。 */
const V = "memo-v05";
const CORE = [
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-180.png",
  "./icon-32.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(V).then((c) =>
      // 逐个加，单个失败不拖垮整个安装
      Promise.all(CORE.map((u) => c.add(u).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航：先网络，3 秒不回就吃缓存
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(V);
        try {
          const fresh = await Promise.race([
            fetch(req),
            new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 3000))
          ]);
          if (fresh && fresh.ok) cache.put(req, fresh.clone());
          return fresh;
        } catch (err) {
          const hit = (await cache.match(req)) || (await cache.match("./index.html"));
          return hit || Response.error();
        }
      })()
    );
    return;
  }

  // 静态资源：先缓存
  e.respondWith(
    (async () => {
      const cache = await caches.open(V);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        return Response.error();
      }
    })()
  );
});
