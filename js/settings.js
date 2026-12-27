// ¡Aprende! — js/settings.js : Réglages et notifications
// ═══════════════════════════════════════════════
// SETTINGS MODAL (mobile-accessible)
// ═══════════════════════════════════════════════
function openSettingsModal() {
  const sfxOn = SFX.sfxEnabled();
  const vibeOn = SFX.vibeEnabled();
  const s = (typeof notifGet === 'function') ? notifGet() : { enabled: false, streakAlert: true, goalCelebrate: true };
  const html = `
    <div style="max-width:420px;margin:auto;max-height:80vh;overflow-y:auto;padding-right:4px">
      <h3 style="margin:0 0 1.2rem;text-align:center;font-size:1.2rem">⚙️ Réglages</h3>

      <!-- APPARENCE -->
      <div style="margin-bottom:1.2rem">
        <div class="set-h">🎨 Apparence</div>
        <div class="set-seg">${[['auto','Auto'],['light','☀️ Clair'],['dark','🌙 Sombre']].map(([v,l]) => `<button class="${fxThemePref() === v ? 'on' : ''}" onclick="fxSetTheme('${v}')">${l}</button>`).join('')}</div>
        <label class="set-row"><span>🖼️ Fond d'écran (Times Square, Barcelone)</span><input type="checkbox" ${fxWallPref() ? 'checked' : ''} onchange="fxSetWall(this.checked)"></label>
        ${DK_MQ.matches ? `<label class="set-row"><span>🖥️ Version ordinateur</span><input type="checkbox" ${dkOn() ? 'checked' : ''} onchange="dkSetOff(!this.checked)"></label>` : ''}
        <label class="set-row"><span>🌫️ Voile sur le fond (texte plus lisible)</span><input type="checkbox" ${fxVeilPref() ? 'checked' : ''} onchange="fxSetVeil(this.checked)"></label>
        <label class="set-row"><span>🌎 Conjugaison : « ustedes » au lieu de « vosotros »</span><input type="checkbox" ${conjUstedes() ? 'checked' : ''} onchange="conjSetUstedes(this.checked)"></label>
      </div>

      <!-- SONS & VIBRATIONS -->
      <div style="margin-bottom:1.2rem">
        <div style="font-weight:800;font-size:.95rem;margin-bottom:.5rem;color:#ffc800">🔊 Sons & Vibrations</div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:.8rem;background:rgba(255,255,255,.05);border-radius:12px;margin-bottom:.6rem">
          <div><div style="font-weight:600">🔊 Effets sonores</div><div style="font-size:.73rem;color:var(--muted)">Sons correct / faux / presque</div></div>
          <label class="notif-toggle">
            <input type="checkbox" id="settings-sfx" ${sfxOn ? 'checked' : ''} onchange="SFX.sfxSetEnabled(this.checked); if(this.checked) SFX.playCorrect();">
            <span class="notif-slider"></span>
          </label>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:.8rem;padding:.8rem;background:rgba(255,255,255,.05);border-radius:12px;margin-bottom:.6rem">
          <div><div style="font-weight:600">🎧 Voix par-dessus ma musique</div><div style="font-size:.73rem;color:var(--muted)">Ta musique ou ta vidéo continue pendant les voix. Sur iPhone, les voix se taisent en mode silencieux.</div></div>
          <label class="notif-toggle" style="flex-shrink:0">
            <input type="checkbox" id="settings-voix-mix" ${voixMixPref() ? 'checked' : ''} onchange="voixSetMix(this.checked)">
            <span class="notif-slider"></span>
          </label>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:.8rem;background:rgba(255,255,255,.05);border-radius:12px">
          <div><div style="font-weight:600">📳 Vibrations</div><div style="font-size:.73rem;color:var(--muted)">Retour haptique correct / faux</div></div>
          <label class="notif-toggle">
            <input type="checkbox" id="settings-vibe" ${vibeOn ? 'checked' : ''} onchange="SFX.vibeSetEnabled(this.checked); if(this.checked) navigator.vibrate && navigator.vibrate(40);">
            <span class="notif-slider"></span>
          </label>
        </div>
      </div>

      <!-- NOTIFICATIONS -->
      <div style="margin-bottom:1.2rem">
        <div style="font-weight:800;font-size:.95rem;margin-bottom:.5rem;color:#1cb0f6">🔔 Notifications</div>
        <div class="gh-card rp-card">${rpCardHTML()}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:.8rem;background:rgba(255,255,255,.05);border-radius:12px;margin-bottom:.6rem">
          <div><div style="font-weight:600">🔥 Alerte streak</div><div style="font-size:.73rem;color:var(--muted)">À 22 h, si tu vas perdre ta série et que l'appli est ouverte</div></div>
          <label class="notif-toggle" style="flex-shrink:0"><input type="checkbox" ${s.streakAlert ? 'checked' : ''} onchange="notifOpt('streakAlert', this.checked)"><span class="notif-slider"></span></label>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:.8rem;background:rgba(255,255,255,.05);border-radius:12px;margin-bottom:.6rem">
          <div><div style="font-weight:600">🎯 Objectif atteint</div><div style="font-size:.73rem;color:var(--muted)">Félicitations quand tu finis ton objectif</div></div>
          <label class="notif-toggle" style="flex-shrink:0"><input type="checkbox" ${s.goalCelebrate ? 'checked' : ''} onchange="notifOpt('goalCelebrate', this.checked)"><span class="notif-slider"></span></label>
        </div>
      </div>

      <!-- DONNÉES -->
      <div style="margin-bottom:1rem">
        <div style="font-weight:800;font-size:.95rem;margin-bottom:.5rem;color:#58cc02">💾 Données</div>
        <div id="gh-card" class="gh-card">${ghCardHTML()}</div>
        <div style="display:flex;gap:.5rem">
          <button onclick="exportProgress(); closeModal('settings-modal')" style="flex:1;padding:.7rem;border:none;border-radius:10px;background:rgba(255,255,255,.1);color:#fff;font-weight:700;cursor:pointer;font-size:.85rem">💾 Exporter</button>
          <button onclick="document.getElementById('import-file-input').click(); closeModal('settings-modal')" style="flex:1;padding:.7rem;border:none;border-radius:10px;background:rgba(255,255,255,.1);color:#fff;font-weight:700;cursor:pointer;font-size:.85rem">📂 Importer</button>
        </div>
      </div>

      <button onclick="closeModal('settings-modal')" style="width:100%;padding:.7rem;border:none;border-radius:12px;background:rgba(255,255,255,.08);color:#fff;cursor:pointer;font-size:.9rem;font-weight:600">Fermer</button>
    </div>
  `;
  showGenericModal('settings-modal', html);
}

// ═══════════════════════════════════════════════
// NOTIFICATIONS SYSTEM
// ═══════════════════════════════════════════════
const NOTIF_DEFAULTS = { enabled: false, streakAlert: true, goalCelebrate: true };
function notifGet() { try { return JSON.parse(localStorage.getItem('aprende_notif') || 'null') || NOTIF_DEFAULTS; } catch(e) { return NOTIF_DEFAULTS; } }
function notifSave(s) { localStorage.setItem('aprende_notif', JSON.stringify(s)); }

function updateNotifDot() {
  const dot = document.getElementById('notif-status-dot');
  if(!dot) return;
  const s = notifGet();
  dot.style.display = 'inline-block';
  dot.style.background = s.enabled ? '#58cc02' : '#888';
}

function openNotifSettings() { openSettingsModal(); const c = document.querySelector('#settings-modal .rp-card'); if(c) c.scrollIntoView({ block: 'center' }); }
function showGenericModal(id, html) {
  let m = document.getElementById(id);
  if(m) { if(m.style.display === 'none') document.body.appendChild(m); m.querySelector('.modal-body').innerHTML = html; m.style.display = 'flex'; return; }   // rouverte : toujours devant les autres
  m = document.createElement('div');
  m.id = id;
  m.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:1rem;backdrop-filter:blur(4px)';
  m.innerHTML = `<div class="modal-body" style="background:var(--card);border-radius:16px;padding:1.5rem;max-width:440px;width:100%;max-height:85vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.5)">${html}</div>`;
  m.addEventListener('click', e => { if(e.target === m) closeModal(id); });
  document.body.appendChild(m);
}
function closeModal(id) { const m = document.getElementById(id); if(m) m.style.display = 'none'; }

function notifOpt(k, v) { notifSave({ ...notifGet(), [k]: v }); }

// ── Alertes locales (appli ouverte) ── les rappels de révision, eux, arrivent même appli fermée : js/rappels.js
let _notifInterval = null;
function scheduleReminder(s) {
  cancelReminder();
  // Check every 60 seconds if it's time to send a reminder
  _notifInterval = setInterval(() => {
    checkReminderTime();
  }, 60000);
}
function cancelReminder() {
  if(_notifInterval) { clearInterval(_notifInterval); _notifInterval = null; }
}

function checkReminderTime() {
  const s = notifGet();
  if(!s.enabled) return;
  const now = new Date();
  const h = now.getHours(), m = now.getMinutes();
  const todayKey = rpgDayKey();

  // Streak danger alert at 22:00 — language-aware
  if(s.streakAlert && h === 22 && m === 0 && !localStorage.getItem('streak_alert_' + todayKey)) {
    const dg = dgGet();
    const ls = (dg.langSessions && dg.langSessions[todayKey]) || {};
    const langFlags = { es: '🇪🇸', ln: '🇨🇩', en: '🇬🇧' };
    const langNames = { es: 'espagnol', ln: 'lingala', en: 'anglais' };
    const inactive = ['es', 'ln', 'en'].filter(l => Math.floor((ls[l] || 0) / 60) < 1);
    const streak = rpg ? rpg.streak : 0;
    if(inactive.length > 0 && streak > 0) {
      const inactiveText = inactive.map(l => `${langFlags[l]} ${langNames[l]}`).join(', ');
      sendLocalNotification(
        '🔥 Streak en danger !',
        inactive.length === 3
          ? `Tu n'as pas révisé du tout aujourd'hui ! Ta série de ${streak} jours va se briser à 4 h du matin !`
          : `Il te manque : ${inactiveText}. Ta série de ${streak} jours t'attend !`,
        'streak-danger'
      );
      localStorage.setItem('streak_alert_' + todayKey, '1');
    }
  }
}

function sendLocalNotification(title, body, tag) {
  if(Notification.permission !== 'granted') return;
  // Try via service worker first (works even if tab is in background on mobile)
  if(navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: 'SCHEDULE_NOTIFICATION',
      delay: 0,
      title, body, tag
    });
  } else {
    // Fallback: direct notification
    try { new Notification(title, { body, tag, icon: '🎓' }); } catch(e) {}
  }
}

// Goal celebration notification
function notifGoalReached() {
  const s = notifGet();
  if(!s.enabled || !s.goalCelebrate) return;
  sendLocalNotification(
    '🎯 Bravo !',
    'Tu as atteint ton objectif quotidien ! Continue comme ça 💪',
    'goal-reached'
  );
}

// ── Boot: start scheduler if enabled — now handled inside initApp()

// ── Hook into dgCheckComplete for goal notifications ──
const _origDgCheckComplete = dgCheckComplete;
dgCheckComplete = function(dg) {
  const k = dgToday(), wasDone = dg['done_' + k];
  _origDgCheckComplete(dg);
  if(!wasDone && dg['done_' + k]) notifGoalReached();
};

// ── Service worker, et bandeau « Nouvelle version » ──
// Une mise à jour s'installe en arrière-plan ; elle s'affiche au prochain chargement. Le bandeau propose de le faire tout de suite.
let _swReg = null, _swChecked = Date.now();
if('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;   // toute première visite : rien à annoncer
  navigator.serviceWorker.register('sw.js').then(r => { _swReg = r; }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if(had) majShow(); });
  // appli laissée ouverte des jours : on revérifie quand on y revient
  document.addEventListener('visibilitychange', () => { if(document.hidden || !_swReg || Date.now() - _swChecked < 30 * 60e3) return; _swChecked = Date.now(); _swReg.update().catch(() => {}); });
}
function majShow() {
  if(document.getElementById('maj')) return;
  const d = document.createElement('div'); d.id = 'maj'; d.setAttribute('role', 'status');
  d.innerHTML = '<span>✨ Nouvelle version</span><button type="button" onclick="location.reload()">Mettre à jour</button><button type="button" class="maj-x" onclick="this.parentNode.remove()" aria-label="Plus tard">✕</button>';
  document.body.appendChild(d);
}
// iOS standalone detection
if(window.navigator.standalone) document.body.classList.add('ios-pwa');
/* ── Menus Jeux : pastilles de catégorie construites à partir des sections existantes ── */
function gamesMenuInit() {
  try { gamesTidy(); } catch(e) { console.warn('[Aprende] rangement des jeux', e); }
  ['home', 'home-ln', 'home-en'].forEach(id => {
    const scr = document.getElementById(id); if(!scr || scr.querySelector('.gm-chips')) return;
    const grids = [...scr.querySelectorAll('.games-grid')].filter(g => !g.closest('.more-games')); if(!grids.length) return;
    const short = t => /conjug|gramm/i.test(t) ? '📋 Conjugaison' : /visuel|synesth/i.test(t) ? '🎨 Visuel' : /tap/i.test(t) ? '⚡ Tap' : /natif|pronon|accent|parler/i.test(t) ? '🗣️ Oral' : t.trim().slice(0, 16);
    const secs = grids.map((g, i) => {
      const wrap = g.parentElement === scr ? g : g.parentElement;
      const head = wrap !== g && wrap.firstElementChild !== g ? wrap.firstElementChild.textContent : '';
      if(wrap !== g) wrap.classList.add('gm-sec');
      return { el: wrap, label: i === 0 && !head.trim() ? '🃏 Vocabulaire' : short(head) };
    });
    const bar = document.createElement('div'); bar.className = 'gm-chips';
    const apply = k => {
      secs.forEach((s, i) => s.el.classList.toggle('gm-hide', k !== -1 && k !== i));
      bar.querySelectorAll('.gm-chip[data-k]').forEach(b => b.classList.toggle('on', +b.dataset.k === k));
    };
    const chip = (txt, k) => { const b = document.createElement('button'); b.className = 'gm-chip'; b.textContent = txt; b.dataset.k = k; b.onclick = () => apply(k); bar.appendChild(b); };
    if(secs.length > 1) { chip('Tous', -1); secs.forEach((s, i) => chip(s.label, i)); }
    const det = document.createElement('button'); det.className = 'gm-chip gm-det'; det.textContent = 'ⓘ Détails';
    det.onclick = () => { det.classList.toggle('on', scr.classList.toggle('gm-details')); };
    bar.appendChild(det);
    secs[0].el.parentElement.insertBefore(bar, secs[0].el);
    apply(-1);
  });
}
try { gamesMenuInit(); } catch(e) { console.warn('[Aprende] menu jeux', e); }
