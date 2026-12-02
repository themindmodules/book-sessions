/* api.js — talks to Google Apps Script (live) or to localStorage (demo). Also small UI helpers. */
(function () {
  const URL_ = (window.APP_CONFIG && window.APP_CONFIG.API_URL || '').trim();
  const demo = !URL_;

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  };
  const baseUrl = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

  const LocalStore = {
    getConfig() { return LS.get('bk_config', null) || core_clone(CORE_DEFAULT_CONFIG); },
    saveConfig(c) { LS.set('bk_config', c); },
    listBookings() { return LS.get('bk_bookings', []); },
    insertBooking(b) { const a = this.listBookings(); a.push(b); LS.set('bk_bookings', a); },
    updateBooking(id, patch) {
      const a = this.listBookings(); const i = a.findIndex(x => x.id === id);
      if (i < 0) throw new Error('Booking not found');
      Object.assign(a[i], patch); LS.set('bk_bookings', a);
    },
    deleteBooking(id) { LS.set('bk_bookings', this.listBookings().filter(x => x.id !== id)); }
  };

  const localCtx = {
    store: LocalStore,
    now: () => new Date(),
    isAdmin: k => k === 'admin',
    ownerEmail: () => 'owner@example.com',
    send: m => { const o = LS.get('bk_outbox', []); o.unshift(Object.assign({ at: new Date().toISOString() }, m)); LS.set('bk_outbox', o.slice(0, 50)); },
    links: {
      decide: (b, d) => baseUrl + 'admin.html?decide=' + d + '&id=' + encodeURIComponent(b.id) + '&t=' + b.token,
      receipt: b => baseUrl + 'receipt.html?id=' + encodeURIComponent(b.id) + '&t=' + b.token
    },
    log: m => console.warn(m)
  };

  async function call(action, payload) {
    if (demo) {
      await new Promise(r => setTimeout(r, 150));
      return core_handle(action, payload || {}, localCtx);
    }
    let res;
    try {
      res = await fetch(URL_, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, payload: payload || {} })
      });
    } catch (e) { throw new Error('Could not reach the server. Check your internet connection.'); }
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'Something went wrong');
    return j.data;
  }

  window.API = {
    demo, call,
    outbox: () => LS.get('bk_outbox', []),
    clearOutbox: () => LS.set('bk_outbox', []),
    resetDemo: () => { ['bk_config', 'bk_bookings', 'bk_outbox'].forEach(k => { try { localStorage.removeItem(k); } catch (e) { } }); }
  };

  /* ---------- UI helpers ---------- */
  window.$ = (s, r) => (r || document).querySelector(s);
  window.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  window.esc = core_esc;
  window.money = core_money;
  window.fmtDate = core_fmtDate;
  window.fmtTime = core_fmtTime;
  window.param = k => new URLSearchParams(location.search).get(k);
  window.receiptUrl = (id, t) => baseUrl + 'receipt.html?id=' + encodeURIComponent(id) + '&t=' + t;
  window.fmtStamp = iso => {
    if (!iso) return '';
    const d = new Date(iso); if (isNaN(d)) return iso;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
      d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  };
  window.toast = (msg, kind) => {
    let box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3700);
  };
  window.demoBanner = (extra) => {
    if (!demo) return;
    const b = document.createElement('div');
    b.className = 'demo-bar';
    b.innerHTML = '<b>Demo mode</b> — data is saved only in this browser, emails go to the admin Outbox. ' + (extra || '');
    document.body.prepend(b);
  };
})();
