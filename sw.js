/**
 * T7 Workout - Service Worker
 * Versione: t7-workout-v149
 * Strategia: Network-first per HTML/navigazione, Cache-first resiliente per asset statici,
 * esclusione API GDPR Art. 9 e streaming video, cache LRU separata per modelli .glb,
 * precache automatico tramite self.__WB_MANIFEST (vite-plugin-pwa injectManifest),
 * bypass completo su localhost in sviluppo e attivazione controllata via messaggio SKIP_WAITING.
 */

const CACHE_NAME = 't7-workout-v149';
const CACHE_NAME_PREFIX = 't7-workout-v';
const RUNTIME_GLB_CACHE_NAME = 't7-glb-runtime-v1';
const RUNTIME_GLB_CACHE_MAX_ENTRIES = 12;
const API_PATH_PREFIX = '/api/';
const VIDEO_STREAM_EXTENSIONS = ['.mp4', '.webm', '.mov'];
const GLB_MODEL_EXTENSION = '.glb';
const HTTP_STATUS_OK = 200;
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
 * Verifica se una risposta HTTP e idonea al caching (solo HTTP 200 e richieste non ranged).
 * Evita di salvare risposte HTTP 206 Partial Content o errori nella cache del Service Worker.
 * @param {Request} request Richiesta HTTP originale
 * @param {Response | undefined} response Risposta ricevuta dalla rete
 * @returns {boolean} True se la risposta puo essere inserita in cache in sicurezza
 */
function isCacheableResponse(request, response) {
    return Boolean(
        response &&
        response.status === HTTP_STATUS_OK &&
        !request.headers.has('range')
    );
}

/**
 * Inserisce una risposta in una cache con guardia HTTP 200, esclusione range e resilienza .catch().
 * @param {string} cacheName Nome della cache di destinazione
 * @param {Request} request Richiesta HTTP chiave
 * @param {Response} response Risposta da clonare e salvare
 * @returns {Promise<void>} Promessa risolta sempre senza rigetti non gestiti
 */
function putInCacheSafe(cacheName, request, response) {
    if (!isCacheableResponse(request, response)) {
        return Promise.resolve();
    }
    const clone = response.clone();
    return caches.open(cacheName)
        .then((cache) => cache.put(request, clone).catch(() => {}))
        .catch(() => {});
}

/**
 * Verifica se il percorso corrisponde a uno stream video (.mp4, .webm, .mov).
 * @param {string} pathname Percorso URL normalizzato
 * @returns {boolean} True se la risorsa e uno stream video da escludere dalla cache
 */
function isVideoStreamPath(pathname) {
    const lowerPath = pathname.toLowerCase();
    return VIDEO_STREAM_EXTENSIONS.some((ext) => lowerPath.endsWith(ext));
}

/**
 * Verifica se il percorso corrisponde a un modello 3D (.glb) destinato alla cache runtime LRU.
 * @param {string} pathname Percorso URL normalizzato
 * @returns {boolean} True se la risorsa e un file .glb
 */
function isGlbModelPath(pathname) {
    return pathname.toLowerCase().endsWith(GLB_MODEL_EXTENSION);
}

/**
 * Salva un modello .glb nella cache runtime LRU dedicata, limitando il numero massimo di voci
 * ed eliminando le voci meno recenti in caso di superamento della soglia configurata.
 * @param {Request} request Richiesta HTTP del modello .glb
 * @param {Response} response Risposta HTTP 200 da memorizzare
 * @returns {Promise<void>} Promessa risolta sempre senza rigetti non gestiti
 */
function putInGlbLruCache(request, response) {
    if (!isCacheableResponse(request, response)) {
        return Promise.resolve();
    }
    const clone = response.clone();
    return caches.open(RUNTIME_GLB_CACHE_NAME)
        .then(async (cache) => {
            // Reinserisce la chiave in coda per preservare l'ordine LRU
            await cache.delete(request).catch(() => {});
            await cache.put(request, clone).catch(() => {});
            const keys = await cache.keys();
            while (keys.length > RUNTIME_GLB_CACHE_MAX_ENTRIES) {
                const oldestKey = keys.shift();
                if (!oldestKey) {
                    break;
                }
                await cache.delete(oldestKey).catch(() => {});
            }
        })
        .catch(() => {});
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
                        // Rimuove solo le versioni stantie t7-workout-v*, preservando RUNTIME_GLB_CACHE_NAME
                        .filter((key) => key.startsWith(CACHE_NAME_PREFIX) && key !== CACHE_NAME)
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

    const requestUrl = new URL(request.url);

    // GDPR Art. 9: nessuna risposta API deve transitare o essere salvata nella cache pubblica
    if (requestUrl.pathname.startsWith(API_PATH_PREFIX)) return;

    // Salta suite di test
    if (requestUrl.pathname.includes('/tests/')) return;

    // Bypass categorico della cache su localhost per garantire asset sempre freschi in sviluppo
    if (isLocalhostRuntime()) {
        return;
    }

    // Bypass dello streaming video (.mp4/.webm/.mov) per evitare risposte HTTP 206 in CACHE_NAME
    if (isVideoStreamPath(requestUrl.pathname)) return;

    // Modelli 3D .glb: cache runtime LRU dedicata (massimo 12 voci)
    if (isGlbModelPath(requestUrl.pathname)) {
        event.respondWith(
            caches.open(RUNTIME_GLB_CACHE_NAME)
                .then((glbCache) => {
                    return glbCache.match(request).then((cached) => {
                        if (cached) return cached;

                        return fetch(request)
                            .then((response) => {
                                if (isCacheableResponse(request, response)) {
                                    putInGlbLruCache(request, response);
                                }
                                return response;
                            })
                            .catch(() => {
                                return new Response('Offline', {
                                    status: HTTP_SERVICE_UNAVAILABLE,
                                    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                                });
                            });
                    });
                })
                .catch(() => {
                    return fetch(request).catch(() => {
                        return new Response('Offline', {
                            status: HTTP_SERVICE_UNAVAILABLE,
                            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                        });
                    });
                })
        );
        return;
    }

    // Pagine HTML / Navigazione: Network-first con guardia HTTP 200 e fallback offline
    if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (isCacheableResponse(request, response)) {
                        putInCacheSafe(CACHE_NAME, request, response);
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
                    if (isCacheableResponse(request, response)) {
                        putInCacheSafe(CACHE_NAME, request, response);
                    }
                    return response;
                })
                .catch(() => {
                    return new Response('Offline', {
                        status: HTTP_SERVICE_UNAVAILABLE,
                        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                    });
                });
        })
    );
});
