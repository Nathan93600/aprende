// ¡Aprende! Service Worker v15 — stale-while-revalidate for instant updates
const CACHE_NAME = 'aprende-v122';
const ASSETS = [
  './',
  'index.html',
  'style.css',
  'desktop.css',
  'js/store-z.js',
  'js/day.js',
  'js/lang.js',
  'js/data-ln.js',
  'js/data-en.js',
  'js/en-oral.js',
  'js/data-es.js',
  'js/core.js',
  'js/games-basic.js',
  'js/conjugation.js',
  'js/journal.js',
  'js/games-memory.js',
  'js/games-words.js',
  'js/sessions.js',
  'js/backup.js',
  'js/srs.js',
  'js/revlog.js',
  'js/stats.js',
  'js/fx.js',
  'js/course.js',
  'js/rpg.js',
  'js/features.js',
  'js/stories.js',
  'js/conj-trainer.js',
  'js/conj-cards.js',
  'js/conj-sentences.js',
  'js/gram-cards.js',
  'js/extra-cards.js',
  'js/srs-types.js',
  'js/leech.js',
  'js/confus.js',
  'js/oral-reports.js',
  'js/pending.js',
  'js/recorder.js',
  'js/desktop.js',
  'js/fusion.js',
  'js/drapeaux.js',
  'fonts/drapeaux.woff2',
  'js/review-reminder.js',
  'js/mix-session.js',
  'js/init.js',
  'js/sfx.js',
  'js/settings.js',
  'js/gh-backup.js',
  'js/plan-c1.js',
  'js/level-test.js',
  'courses/es.js',
  'courses/ln.js',
  'courses/en.js',
  'courses/plan_c1.js',
  'courses/feedback.js',
  'courses/feedback_es.js',
  'courses/feedback_es2.js',
  'courses/feedback_ln.js',
  'courses/feedback_en_deck.js',
  'courses/feedback_en_deck2.js',
  'courses/feedback_es_deck.js',
  'courses/feedback_es_deck2.js',
  'courses/feedback_es_deck3.js',
  'courses/feedback_ln_deck.js',
  'courses/feedback_tips.js',
  'courses/genere_traites.js',
  'courses/grammar_en.js',
  'courses/phrases2.js',
  'courses/oral_idiomatic.js',
  'audio/manifest.js',
  'manifest.json',
  'img/wall-en-dark.jpg',
  'img/wall-en-light.jpg',
  'img/wall-es-dark.jpg',
  'img/wall-es-light.jpg',
  'img/wall-ln-dark.jpg',
  'img/wall-ln-light.jpg'
];

self.addEventListener('install', e => {
  // cache: 'reload' : on ignore le cache HTTP du navigateur (sinon une ancienne version peut être reprise pendant 10 min)
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).hostname === 'api.github.com') return;   // sauvegardes : toujours en direct
  // Audio : laissé au réseau (Safari le demande par morceaux, ce que le cache ne sait pas servir)
  if (/\/audio\/.+\.mp3$/.test(new URL(e.request.url).pathname)) return;

  // Stale-while-revalidate: serve from cache immediately, fetch fresh in background
  e.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(e.request).then(cached => {
        // cache: 'no-cache' : le navigateur revérifie auprès du site (réponse légère si rien n'a changé)
        const fetchPromise = fetch(e.request, { cache: 'no-cache' }).then(resp => {
          if (resp.ok && resp.type === 'basic') {
            cache.put(e.request, resp.clone());
          }
          return resp;
        }).catch(() => cached); // offline fallback

        return cached || fetchPromise; // serve cache first if available, otherwise wait for network
      })
    )
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
      if (cs.length > 0) { cs[0].focus(); } else { clients.openWindow('./'); }
    })
  );
});

self.addEventListener('periodicsync', e => {
  if (e.tag === 'aprende-reminder') e.waitUntil(checkAndNotify());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SCHEDULE_NOTIFICATION') {
    const { delay, title, body, tag } = e.data;
    setTimeout(() => {
      self.registration.showNotification(title, {
        body, tag,
        icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🎓</text></svg>',
        badge: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🎓</text></svg>',
        vibrate: [200, 100, 200], renotify: true, requireInteraction: false
      });
    }, delay);
  }
  if (e.data && e.data.type === 'CHECK_REMINDER') checkAndNotify();
});

async function checkAndNotify() {
  try {
    const cs = await clients.matchAll({ type: 'window' });
    if (cs.length === 0) {
      await self.registration.showNotification('¡Aprende! 🎓', {
        body: "C'est l'heure de réviser ! Ta série t'attend 🔥",
        tag: 'daily-reminder',
        icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">🎓</text></svg>',
        vibrate: [200, 100, 200], renotify: true
      });
    }
  } catch(err) {}
}
