/*
 * core.js — shared booking logic.
 *
 * Used in TWO places (single source of truth):
 *   1. In the browser (demo mode, data stored in localStorage)
 *   2. Pasted into Google Apps Script as "Core.gs" (live mode, data in Google Sheet)
 *
 * Keep this file free of window / document / localStorage.
 */

const CORE_FIELDS = [
  'id', 'token', 'createdAt', 'source', 'status', 'payment',
  'name', 'email', 'phone',
  'serviceId', 'serviceName', 'tierLabel', 'minutes', 'price', 'topic', 'notes',
  'date', 'time', 'paidAt', 'payMethod', 'txnRef', 'decidedAt'
];

const CORE_DEFAULT_CONFIG = {
  settings: {
    businessName: 'My Sessions',
    tagline: 'Learn, grow and get unstuck — one conversation at a time.',
    ownerName: 'Your Name',
    ownerEmail: '',
    upiId: 'yourname@upi',
    payeeName: 'Your Name',
    siteUrl: '',
    windowDays: 14,
    minNoticeHours: 6,
    maxPendingPerEmail: 2,     // spam: one email can hold at most N unconfirmed requests
    maxRequestsPerDay: 25,     // spam: total new web requests accepted per day
    pendingExpiryHours: 24,    // spam: unconfirmed requests stop blocking the slot after N hours
    slotsByDay: {
      '0': ['11:00', '14:00'],
      '1': ['10:00', '12:00', '16:00', '18:00'],
      '2': ['10:00', '12:00', '16:00', '18:00'],
      '3': ['10:00', '12:00', '16:00', '18:00'],
      '4': ['10:00', '12:00', '16:00', '18:00'],
      '5': ['10:00', '12:00', '16:00', '18:00'],
      '6': ['11:00', '14:00', '17:00']
    },
    receiptNote: 'Thank you! Please pay using the QR / UPI ID above. Keep the UTR / transaction ID for reference.'
  },
  services: [
    {
      id: 'one-on-one', name: '1-on-1 Session', icon: '🎯', active: true,
      desc: 'A focused, personal session on the topic of your choice.',
      topics: ['Electronics & Embedded', 'PCB Design', 'Coding / Projects', 'Content Creation'],
      tiers: [
        { id: '1h', label: '1 hour', minutes: 60, price: 500,
          content: ['Deep-dive on one specific problem', 'Live Q&A and doubt solving', 'Short summary notes after the call'] },
        { id: '2h', label: '2 hours', minutes: 120, price: 1000,
          content: ['Everything in the 1 hour session', 'Hands-on walkthrough with screen share', 'Personal action plan + resource list', 'One follow-up question over email'] }
      ]
    },
    {
      id: 'career', name: 'Career Guidance', icon: '🧭', active: true,
      desc: 'Clarity on what to do next — roadmap, resume, interviews or higher studies.',
      topics: ['Career roadmap', 'Resume / portfolio review', 'Interview preparation', 'Higher studies', 'Switching fields'],
      tiers: [
        { id: '30m', label: '30 minutes', minutes: 30, price: 300,
          content: ['Clarity on one career question', 'Top 3 next steps'] },
        { id: '60m', label: '1 hour', minutes: 60, price: 600,
          content: ['Detailed profile review', 'Personalised 30-day roadmap', 'Curated resource list'] }
      ]
    },
    {
      id: 'talk', name: 'General Talk', icon: '💬', active: true,
      desc: 'An open, relaxed conversation — ideas, feedback or just a chat.',
      topics: ['Brainstorm an idea', 'Feedback on my work', 'Just talk'],
      tiers: [
        { id: '30m', label: '30 minutes', minutes: 30, price: 200, content: ['Open, relaxed conversation'] },
        { id: '60m', label: '1 hour', minutes: 60, price: 400, content: ['Open conversation', 'Honest feedback + ideas to try'] }
      ]
    }
  ]
};

/* ---------------- small helpers ---------------- */

function core_clone(o) { return JSON.parse(JSON.stringify(o)); }
function core_pad(n) { return (n < 10 ? '0' : '') + n; }
function core_toMin(t) { const p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
function core_dateStr(d) { return d.getFullYear() + '-' + core_pad(d.getMonth() + 1) + '-' + core_pad(d.getDate()); }
function core_parseDate(s) { const p = String(s).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
function core_str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }
function core_rand(n) {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = '';
  for (let i = 0; i < n; i++) s += c.charAt(Math.floor(Math.random() * c.length));
  return s;
}
function core_newId(now) {
  return 'R' + String(now.getFullYear()).slice(2) + core_pad(now.getMonth() + 1) + core_pad(now.getDate()) + '-' + core_rand(4);
}
function core_esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function core_money(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
function core_fmtDate(s) {
  if (!s) return '';
  const d = core_parseDate(s);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return days[d.getDay()] + ', ' + d.getDate() + ' ' + mon[d.getMonth()] + ' ' + d.getFullYear();
}
function core_fmtTime(t) {
  if (!t) return '';
  const m = core_toMin(t), h = Math.floor(m / 60), mm = m % 60;
  return ((h + 11) % 12 + 1) + ':' + core_pad(mm) + (h < 12 ? ' AM' : ' PM');
}
/*
 * UPI apps (GPay/PhonePe) often decline QR / links with a pre-filled amount when the
 * UPI ID is a personal (non-merchant) account. So by default the QR carries only the
 * UPI ID + name and the customer types the amount. Turn on settings.qrWithAmount once
 * you use a business / merchant UPI ID.
 */
function core_upiLink(S, amount, id) {
  let u = 'upi://pay?pa=' + encodeURIComponent(String(S.upiId || '').trim()).replace(/%40/g, '@') +
    '&pn=' + encodeURIComponent(String(S.payeeName || S.ownerName || '').trim()) + '&cu=INR';
  if (S.qrWithAmount) u += '&am=' + Number(amount || 0).toFixed(2) + '&tn=' + encodeURIComponent(String(id).replace(/[^A-Za-z0-9]/g, ''));
  return u;
}
function core_payHint(S, b) {
  return S.qrWithAmount
    ? 'Amount is filled in automatically.'
    : 'Enter ' + core_money(b.price) + ' as the amount, and write ' + b.id + ' in the payment note.';
}

function core_publicSettings(S) {
  const out = core_clone(S);
  delete out.ownerEmail;
  return out;
}
function core_publicBooking(b) {
  const out = Object.assign({}, b);
  delete out.token;
  return out;
}

/* ---------------- slots ---------------- */

/** A pending request older than pendingExpiryHours no longer holds its slot. */
function core_isExpired(b, S, now) {
  if (b.status !== 'pending') return false;
  const h = Number(S && S.pendingExpiryHours);
  if (!h) return false;
  return now - new Date(b.createdAt) > h * 3600000;
}

function core_busy(bookings, S, now, exceptId) {
  return bookings
    .filter(function (b) {
      if (!b.date || !b.time || b.id === exceptId) return false;
      if (b.status === 'confirmed') return true;
      return b.status === 'pending' && !(S && now && core_isExpired(b, S, now));
    })
    .map(function (b) { return { date: b.date, time: b.time, minutes: Number(b.minutes) || 60 }; });
}

/** returns 'ok' | 'busy' | 'past' | 'invalid' */
function core_slotStatus(S, busy, date, time, minutes, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(time || '')) return 'invalid';
  const d = core_parseDate(date);
  const slots = (S.slotsByDay && S.slotsByDay[String(d.getDay())]) || [];
  if (slots.indexOf(time) < 0) return 'invalid';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((d - today) / 86400000);
  if (diff < 0 || diff >= Number(S.windowDays || 14)) return 'invalid';
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(core_toMin(time) / 60), core_toMin(time) % 60);
  if (start - now < Number(S.minNoticeHours || 0) * 3600000) return 'past';
  const s = core_toMin(time), e = s + Number(minutes || 60);
  const clash = busy.some(function (x) {
    if (x.date !== date) return false;
    const xs = core_toMin(x.time), xe = xs + Number(x.minutes || 60);
    return xs < e && s < xe;
  });
  return clash ? 'busy' : 'ok';
}

/* ---------------- config validation ---------------- */

function core_slug(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || core_rand(5).toLowerCase();
}

function core_validateConfig(c) {
  if (!c || !c.settings || !Array.isArray(c.services)) throw new Error('Invalid config');
  const S = c.settings;
  S.windowDays = Math.max(1, Math.min(90, Number(S.windowDays) || 14));
  S.minNoticeHours = Math.max(0, Number(S.minNoticeHours) || 0);
  S.qrWithAmount = S.qrWithAmount === true || S.qrWithAmount === 'true';
  S.maxPendingPerEmail = Math.max(1, Math.min(20, Number(S.maxPendingPerEmail) || 2));
  S.maxRequestsPerDay = Math.max(1, Math.min(500, Number(S.maxRequestsPerDay) || 25));
  S.pendingExpiryHours = Math.max(1, Math.min(720, Number(S.pendingExpiryHours) || 24));
  const slots = {};
  for (let i = 0; i < 7; i++) {
    const arr = (S.slotsByDay && S.slotsByDay[String(i)]) || [];
    slots[String(i)] = arr
      .map(function (t) { const m = String(t).trim().match(/^(\d{1,2}):(\d{2})$/); return m ? core_pad(Number(m[1])) + ':' + m[2] : null; })
      .filter(function (t) { return t && core_toMin(t) < 1440; })
      .filter(function (t, i2, a) { return a.indexOf(t) === i2; })
      .sort();
  }
  S.slotsByDay = slots;
  const seen = {};
  c.services.forEach(function (s) {
    if (!core_str(s.name)) throw new Error('Every service needs a name');
    s.id = s.id || core_slug(s.name);
    if (seen[s.id]) s.id = s.id + '-' + core_rand(3).toLowerCase();
    seen[s.id] = true;
    s.topics = (s.topics || []).map(function (t) { return core_str(t, 120); }).filter(Boolean);
    s.tiers = (s.tiers || []).filter(function (t) { return core_str(t.label); });
    if (!s.tiers.length) throw new Error('"' + s.name + '" needs at least one duration / price option');
    const tseen = {};
    s.tiers.forEach(function (t) {
      t.id = t.id || core_slug(t.label);
      if (tseen[t.id]) t.id = t.id + '-' + core_rand(3).toLowerCase();
      tseen[t.id] = true;
      t.minutes = Math.max(5, Number(t.minutes) || 60);
      t.price = Math.max(0, Number(t.price) || 0);
      t.content = (t.content || []).map(function (x) { return core_str(x, 200); }).filter(Boolean);
    });
  });
  return c;
}

/* ---------------- emails ---------------- */

function core_mailWrap(S, title, inner) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1d1b16">' +
    '<div style="padding:18px 22px;background:#2f5d50;color:#fff;border-radius:12px 12px 0 0;font-size:18px;font-weight:bold">' + core_esc(S.businessName) + '</div>' +
    '<div style="padding:22px;border:1px solid #e6e1d6;border-top:0;border-radius:0 0 12px 12px;background:#fff">' +
    '<h2 style="margin:0 0 14px;font-size:20px">' + core_esc(title) + '</h2>' + inner + '</div></div>';
}
function core_mailTable(b) {
  const rows = [
    ['Receipt / Request ID', b.id],
    ['Service', b.serviceName + (b.tierLabel ? ' — ' + b.tierLabel : '')],
    ['Topic', b.topic],
    ['When', b.date ? core_fmtDate(b.date) + ', ' + core_fmtTime(b.time) : ''],
    ['Name', b.name], ['Email', b.email], ['Phone', b.phone],
    ['Notes', b.notes],
    ['Amount', core_money(b.price)]
  ].filter(function (r) { return r[1]; });
  return '<table style="border-collapse:collapse;width:100%;font-size:14px;margin:8px 0 16px">' +
    rows.map(function (r) {
      return '<tr><td style="padding:6px 8px;color:#6b665c;border-bottom:1px solid #eee;width:40%">' + core_esc(r[0]) +
        '</td><td style="padding:6px 8px;border-bottom:1px solid #eee"><b>' + core_esc(r[1]) + '</b></td></tr>';
    }).join('') + '</table>';
}
function core_btn(href, label, color) {
  return '<a href="' + core_esc(href) + '" style="display:inline-block;padding:11px 20px;margin:4px 6px 4px 0;border-radius:8px;background:' +
    (color || '#2f5d50') + ';color:#fff;text-decoration:none;font-weight:bold">' + core_esc(label) + '</a>';
}
function core_qrImg(ctx, S, b) {
  const upi = core_upiLink(S, b.price, b.id);
  // Live mode attaches the QR inside the email (cid:upiqr) — external image links look spammy.
  const src = ctx.inlineQr ? 'cid:upiqr' : 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=' + encodeURIComponent(upi);
  return '<div style="text-align:center;margin:16px 0;padding:16px;border:1px dashed #cfc8b8;border-radius:12px">' +
    '<div style="font-size:13px;color:#6b665c">Scan with any UPI app to pay</div>' +
    '<img src="' + core_esc(src) + '" width="220" height="220" alt="UPI QR code" style="margin:10px auto;display:block">' +
    '<div style="font-size:22px;font-weight:bold">' + core_money(b.price) + '</div>' +
    '<div style="font-size:13px;color:#6b665c">UPI ID: <b>' + core_esc(S.upiId) + '</b></div>' +
    '<div style="font-size:13px;color:#6b665c;margin-top:6px">' + core_esc(core_payHint(S, b)) + '</div></div>';
}

function core_mailOwnerRequest(b, S, ctx) {
  const inner = '<p>New booking request — please confirm or reject.</p>' + core_mailTable(b) +
    core_btn(ctx.links.decide(b, 'confirm'), 'Confirm slot', '#2f7d4f') +
    core_btn(ctx.links.decide(b, 'reject'), 'Reject', '#b4442f') +
    '<p style="font-size:12px;color:#6b665c;margin-top:16px">You can also manage this from your admin panel.</p>';
  return { to: S.ownerEmail || (ctx.ownerEmail && ctx.ownerEmail()) || '', subject: 'Booking request from ' + b.name + ' - ' + b.serviceName + ', ' + core_fmtDate(b.date) + ' ' + core_fmtTime(b.time), html: core_mailWrap(S, 'New booking request', inner) };
}
function core_mailConfirmed(b, S, ctx) {
  const unpaid = b.payment !== 'paid';
  const inner = '<p>Hi ' + core_esc(b.name) + ', your ' + (b.date ? 'session is <b>confirmed</b>.' : 'receipt is ready.') + '</p>' + core_mailTable(b) +
    (unpaid ? core_qrImg(ctx, S, b) : '<p style="color:#2f7d4f;font-weight:bold">Payment received. Thank you!</p>') +
    core_btn(ctx.links.receipt(b, S), 'View or download receipt') +
    (S.receiptNote ? '<p style="font-size:13px;color:#6b665c;margin-top:16px">' + core_esc(S.receiptNote) + '</p>' : '');
  return {
    to: b.email, subject: (b.date ? 'Your session is confirmed - ' : 'Your receipt - ') + b.serviceName + ' (' + b.id + ')',
    html: core_mailWrap(S, b.date ? 'Booking confirmed' : 'Your receipt', inner),
    qr: unpaid ? core_upiLink(S, b.price, b.id) : ''
  };
}
function core_mailPaid(b, S, ctx) {
  const inner = '<p>Hi ' + core_esc(b.name) + ', we have received your payment of <b>' + core_money(b.price) + '</b>. Thank you!</p>' +
    core_mailTable(b) + core_btn(ctx.links.receipt(b, S), 'View paid receipt');
  return { to: b.email, subject: 'Payment received - receipt ' + b.id, html: core_mailWrap(S, 'Payment received', inner) };
}
function core_mailDeclined(b, S, why) {
  const inner = '<p>Hi ' + core_esc(b.name) + ', sorry — your request for <b>' + core_esc(core_fmtDate(b.date) + ' ' + core_fmtTime(b.time)) +
    '</b> could not be ' + (why === 'cancelled' ? 'kept and has been cancelled' : 'confirmed') + '. Please pick another slot on the website.</p>' + core_mailTable(b) +
    (S.siteUrl ? core_btn(S.siteUrl, 'Choose another slot') : '');
  return { to: b.email, subject: (why === 'cancelled' ? 'Your booking was cancelled - ' : 'Slot not available - ') + b.serviceName + ' (' + b.id + ')', html: core_mailWrap(S, why === 'cancelled' ? 'Booking cancelled' : 'Slot not available', inner) };
}
function core_send(ctx, mail) {
  if (!mail || !mail.to) return false;
  try { ctx.send(mail); return true; } catch (e) { if (ctx.log) ctx.log('Mail failed: ' + e); return false; }
}

/* ---------------- actions ---------------- */

function core_find(store, id) {
  const b = store.listBookings().filter(function (x) { return x.id === id; })[0];
  if (!b) throw new Error('Booking not found');
  return b;
}

function core_setStatus(ctx, S, b, status, notify) {
  if (status === 'confirmed' && b.date && b.time) {
    // the request may have expired and someone else may have taken the slot meanwhile
    const others = core_busy(ctx.store.listBookings(), S, ctx.now(), b.id);
    const s = core_toMin(b.time), e = s + (Number(b.minutes) || 60);
    const clash = others.some(function (x) {
      return x.date === b.date && core_toMin(x.time) < e && s < core_toMin(x.time) + x.minutes;
    });
    if (clash) throw new Error('This slot overlaps another active booking. Reject this one or cancel the other first.');
  }
  const patch = { status: status, decidedAt: ctx.now().toISOString() };
  ctx.store.updateBooking(b.id, patch);
  const nb = Object.assign({}, b, patch);
  if (notify !== false) {
    if (status === 'confirmed') core_send(ctx, core_mailConfirmed(nb, S, ctx));
    if (status === 'rejected') core_send(ctx, core_mailDeclined(nb, S, 'rejected'));
    if (status === 'cancelled') core_send(ctx, core_mailDeclined(nb, S, 'cancelled'));
  }
  return nb;
}

function core_handle(action, p, ctx) {
  p = p || {};
  const store = ctx.store;
  const cfg = store.getConfig();
  const S = cfg.settings;
  const now = ctx.now();

  if (String(action).indexOf('admin.') === 0 && !ctx.isAdmin(p.key)) throw new Error('Wrong admin key');

  switch (action) {
    case 'catalog':
      return {
        settings: core_publicSettings(S),
        services: cfg.services.filter(function (s) { return s.active !== false; }),
        busy: core_busy(store.listBookings(), S, now),
        serverNow: now.toISOString()
      };

    case 'book': {
      /* ---- spam protection ---- */
      // 1. honeypot: a hidden field only bots fill in. Pretend success, save nothing.
      if (core_str(p.website)) return { id: core_newId(now), token: core_rand(16) };
      // 2. humans take a few seconds to fill the form
      if (!(Number(p.elapsed) >= 4000)) throw new Error('That was too quick. Please check your details and try again.');
      // 3. global burst limit (Apps Script supplies ctx.throttle)
      if (ctx.throttle && !ctx.throttle()) throw new Error('Too many requests right now. Please try again in a minute.');
      const all = store.listBookings();
      // 4. daily cap on new web requests
      const todayStr = core_dateStr(now);
      const todayCount = all.filter(function (b) { return b.source === 'web' && b.createdAt && core_dateStr(new Date(b.createdAt)) === todayStr; }).length;
      if (todayCount >= Number(S.maxRequestsPerDay || 25)) throw new Error('We have received a lot of requests today. Please try again tomorrow.');
      // 5. one email can't hold many unconfirmed slots
      const em = core_str(p.email, 120).toLowerCase();
      const open = all.filter(function (b) { return b.email === em && b.status === 'pending' && !core_isExpired(b, S, now); }).length;
      if (open >= Number(S.maxPendingPerEmail || 2)) throw new Error('You already have ' + open + ' request(s) waiting for confirmation. Please wait for a reply before booking more.');

      const svc = cfg.services.filter(function (s) { return s.id === p.serviceId && s.active !== false; })[0];
      if (!svc) throw new Error('Please choose a service.');
      const tier = (svc.tiers || []).filter(function (t) { return t.id === p.tierId; })[0];
      if (!tier) throw new Error('Please choose a duration.');
      const name = core_str(p.name, 80), email = core_str(p.email, 120).toLowerCase();
      const phone = core_str(p.phone, 20), topic = core_str(p.topic, 120), notes = core_str(p.notes, 1000);
      if (!name) throw new Error('Please enter your name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email.');
      if (!topic) throw new Error('Please choose a topic.');
      const st = core_slotStatus(S, core_busy(all, S, now), p.date, p.time, Number(tier.minutes), now);
      if (st !== 'ok') throw new Error(st === 'busy' ? 'Sorry, that slot was just taken. Please pick another.' : 'That slot is not available any more.');
      const b = {
        id: core_newId(now), token: core_rand(16), createdAt: now.toISOString(), source: 'web',
        status: 'pending', payment: 'unpaid', name: name, email: email, phone: phone,
        serviceId: svc.id, serviceName: svc.name, tierLabel: tier.label, minutes: Number(tier.minutes), price: Number(tier.price),
        topic: topic, notes: notes, date: p.date, time: p.time, paidAt: '', payMethod: '', txnRef: '', decidedAt: ''
      };
      store.insertBooking(b);
      core_send(ctx, core_mailOwnerRequest(b, S, ctx));
      return { id: b.id, token: b.token };
    }

    case 'receipt': {
      const b = store.listBookings().filter(function (x) { return x.id === p.id; })[0];
      if (!b || b.token !== p.token) throw new Error('Receipt not found. Please check the link.');
      return { booking: core_publicBooking(b), settings: core_publicSettings(S) };
    }

    case 'decide': {
      const b = store.listBookings().filter(function (x) { return x.id === p.id; })[0];
      if (!b || b.token !== p.token) throw new Error('Request not found.');
      if (b.status !== 'pending') return { booking: core_publicBooking(b), already: true };
      return { booking: core_publicBooking(core_setStatus(ctx, S, b, p.decision === 'confirm' ? 'confirmed' : 'rejected')) };
    }

    /* ----- admin ----- */
    case 'admin.ping':
      return { ok: true };

    case 'admin.load': {
      const list = store.listBookings().slice().sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
      return { config: cfg, bookings: list };
    }

    case 'admin.saveConfig': {
      const c = core_validateConfig(core_clone(p.config));
      store.saveConfig(c);
      return { config: c };
    }

    case 'admin.setStatus': {
      if (['pending', 'confirmed', 'rejected', 'cancelled'].indexOf(p.status) < 0) throw new Error('Bad status');
      return { booking: core_setStatus(ctx, S, core_find(store, p.id), p.status, p.notify) };
    }

    case 'admin.setPayment': {
      const b = core_find(store, p.id);
      const patch = p.paid
        ? { payment: 'paid', paidAt: core_str(p.paidAt, 30) || now.toISOString(), payMethod: core_str(p.method, 30) || 'UPI', txnRef: core_str(p.txnRef, 60) }
        : { payment: 'unpaid', paidAt: '', payMethod: '', txnRef: '' };
      store.updateBooking(b.id, patch);
      const nb = Object.assign({}, b, patch);
      if (p.paid && p.notify) core_send(ctx, core_mailPaid(nb, S, ctx));
      return { booking: nb };
    }

    case 'admin.manual': {
      const name = core_str(p.name, 80), item = core_str(p.item, 120), amount = Number(p.amount);
      if (!name) throw new Error('Customer name is required');
      if (!item) throw new Error('Item / service is required');
      if (!(amount >= 0)) throw new Error('Enter a valid amount');
      const email = core_str(p.email, 120).toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email');
      const b = {
        id: core_newId(now), token: core_rand(16), createdAt: now.toISOString(), source: 'manual',
        status: 'confirmed', payment: p.paid ? 'paid' : 'unpaid', name: name, email: email, phone: core_str(p.phone, 20),
        serviceId: '', serviceName: item, tierLabel: core_str(p.variant, 60), minutes: '', price: amount,
        topic: core_str(p.topic, 120), notes: core_str(p.notes, 1000), date: core_str(p.date, 10), time: core_str(p.time, 5),
        paidAt: p.paid ? now.toISOString() : '', payMethod: p.paid ? (core_str(p.method, 30) || 'UPI') : '', txnRef: p.paid ? core_str(p.txnRef, 60) : '',
        decidedAt: now.toISOString()
      };
      store.insertBooking(b);
      let mailed = false;
      if (p.sendEmail && email) mailed = core_send(ctx, core_mailConfirmed(b, S, ctx));
      return { booking: b, mailed: mailed };
    }

    case 'admin.resend': {
      const b = core_find(store, p.id);
      if (!b.email) throw new Error('No email for this customer');
      const m = b.status === 'confirmed' ? core_mailConfirmed(b, S, ctx) : (b.status === 'pending' ? core_mailOwnerRequest(b, S, ctx) : core_mailDeclined(b, S, b.status));
      if (!core_send(ctx, m)) throw new Error('Could not send email');
      return { ok: true };
    }

    case 'admin.delete':
      core_find(store, p.id);
      store.deleteBooking(p.id);
      return { ok: true };

    default:
      throw new Error('Unknown action: ' + action);
  }
}
