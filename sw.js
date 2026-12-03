/**
 * T7 Workout - Service Worker
 * Versione: t7-workout-v129
 * Strategia: Network-first per HTML/navigazione, Cache-first resiliente per asset statici,
 * precache automatico tramite self.__WB_MANIFEST (vite-plugin-pwa injectManifest),
 * bypass completo su localhost in sviluppo e attivazione controllata via messaggio SKIP_WAITING.
 */

const CACHE_NAME = 't7-workout-v129';
const OFFLINE_URL = './offline.html';
const SKIP_WAITING_MESSAGE_TYPE = 'SKIP_WAITING';
const HTTP_SERVICE_UNAVAILABLE = 503;

const CORE_ASSETS = [
    './',
    './index.html',
    './offline.html',
    './manifest.json',
    './icons/icon-180.png',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-512.png'
];

const INJECTED_MANIFEST = self.__WB_MANIFEST || [];

/**
 * Normalizza una voce del manifest Workbox (stringa o oggetto { url, revision }) in URL precacheabile.
 * @param {string | { url?: string }} entry Voce del manifest di precache iniettato da vite-plugin-pwa
 * @returns {string | null} Percorso normalizzato oppure null se non valido
 */
function resolveManifestUrl(entry) {
    const rawUrl = typeof entry === 'string'
        ? entry
        : (entry && typeof entry.url === 'string' ? entry.url : '');
    if (!rawUrl) {
        return null;
    }
    if (
        rawUrl.startsWith('./') ||
        rawUrl.startsWith('/') ||
        rawUrl.startsWith('http://') ||
        rawUrl.startsWith('https://')
    ) {
        return rawUrl;
    }
    return `./${rawUrl}`;
}

/**
 * Costruisce l'elenco deduplicato di asset da inserire in cache in fase di installazione.
 * Unisce gli asset core della shell PWA con gli asset hashati iniettati da self.__WB_MANIFEST.
 * @returns {string[]} Lista univoca di URL da pre-caricare
 */
function buildPrecacheAssetList() {
    const assetSet = new Set(CORE_ASSETS);
    if (Array.isArray(INJECTED_MANIFEST)) {
        for (const entry of INJECTED_MANIFEST) {
            const resolved = resolveManifestUrl(entry);
            if (resolved) {
                assetSet.add(resolved);
            }
        }
    }
    return Array.from(assetSet);
}

/**
 * Verifica se il Service Worker e in esecuzione su ambiente locale di sviluppo.
 * @returns {boolean} True se l'host e localhost o loopback IPv4/IPv6
 */
function isLocalhostRuntime() {
    const host = self.location.hostname;
    return Boolean(
        host === 'localhost' ||
        host === '[::1]' ||
        host.match(/^127(?:\.(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)){3}$/)
    );
}

/**
 * Restituisce la pagina offline in cache oppure una risposta HTTP 503 di ripiego controllato.
 * @returns {Promise<Response>} Risposta di fallback offline mai rifiutata
 */
function resolveOfflineFallback() {
    return caches.match(OFFLINE_URL).then((offlineResponse) => {
        if (offlineResponse) {
            return offlineResponse;
        }
        return new Response('Offline', {
            status: HTTP_SERVICE_UNAVAILABLE,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
    });
}

// ── INSTALL ──────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
    const assetsToPrecache = buildPrecacheAssetList();
    console.log(`[SW] Installing ${CACHE_NAME} (${assetsToPrecache.length} assets)...`);
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            // Caricamento tollerante: un singolo asset mancante non abortisce l'intera installazione
            const cachePromises = assetsToPrecache.map((asset) => {
                return cache.add(asset).catch((err) => {
                    console.warn(`[SW] Warning: asset non pre-caricato (${asset}):`, err);
                });
            });
            return Promise.allSettled(cachePromises);
        })
    );
});

// ── MESSAGE (Controlled Activation) ──────────────────────────────
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === SKIP_WAITING_MESSAGE_TYPE) {
        console.log(`[SW] Skip waiting attivato su richiesta esplicita (${CACHE_NAME}).`);
        self.skipWaiting();
    }
});

// ── ACTIVATE ─────────────────────────────────────────────────────
self.addEventListener('activate', (event) => {
    console.log(`[SW] Activating ${CACHE_NAME}...`);
    event.waitUntil(
        caches.keys()
            .then((keys) => {
                return Promise.all(
                    keys
                        .filter((key) => key !== CACHE_NAME)
                        .map((key) => {
                            console.log('[SW] Eliminazione vecchia cache stantia:', key);
                            return caches.delete(key);
                        })
                );
            })
            .then(() => {
                console.log('[SW] Clients claim completato');
                return self.clients.claim();
            })
    );
});

// ── FETCH ────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
    const { request } = event;

    // Salta richieste non GET
    if (request.method !== 'GET') return;

    // Salta richieste cross-origin
    if (!request.url.startsWith(self.location.origin)) return;

    // Salta suite di test
    if (request.url.includes('/tests/')) return;

    // Bypass categorico della cache su localhost per garantire asset sempre freschi in sviluppo
    if (isLocalhostRuntime()) {
        return;
    }

    // Pagine HTML / Navigazione: Network-first con verifica response.ok e fallback offline
    if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response && response.ok) {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
                    }
                    return response;
                })
                .catch(() => {
                    return caches.match(request)
                        .then((cached) => cached || resolveOfflineFallback());
                })
        );
        return;
    }

    // Asset statici (JS, CSS, immagini, font): Cache-first con fallback di rete e .catch() resiliente
    event.respondWith(
        caches.match(request).then((cached) => {
            if (cached) return cached;

            return fetch(request)
                .then((response) => {
                    if (response && response.ok) {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
                    }
                    return response;
                })
                .catch(() => {
                    return new Response('Offline', {
                        status: 503,
                        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                    });
                });
        })
    );
});
