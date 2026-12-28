// Raise the number with every release, otherwise phones keep the old version.
const CACHE = 'gym-app-2'
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png', 'js/app.js', 'js/chart.js', 'js/dom.js', 'js/logic.js', 'js/store.js', 'js/timer.js']

self.addEventListener('install', event => {
  self.skipWaiting()
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names =>
    Promise.all(names.filter(n => n.startsWith('gym-app-') && n !== CACHE).map(n => caches.delete(n)))))
})
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  event.respondWith(caches.open(CACHE).then(cache => cache.match(event.request, { ignoreSearch: true })).then(hit => hit ?? fetch(event.request)))
})
