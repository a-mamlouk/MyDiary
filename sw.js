// Offline support: the app files are cached on first visit, then served from the cache
// (and refreshed in the background, so the next open has the latest version).
// prepare-web.js replaces __VERSION__ with the app version so every release gets a fresh cache.
const VERSION = "__VERSION__";
const CACHE = "diary-" + VERSION;
const SHELL = ["./", "index.html", "app.js", "storage.js", "style.css", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))) // bypass the browser's HTTP cache
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("diary-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  // only our own files; pictures added "from link" come from other sites and go straight to the network
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(fresh); return hit; }
    return (await fresh) || (req.mode === "navigate" ? cache.match("index.html") : Response.error());
  }));
});
