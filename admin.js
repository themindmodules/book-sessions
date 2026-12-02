/* admin.js — owner panel. Every action is checked on the server with the admin key. */
const KEY_SLOT = 'bk_admin_key';
const IDLE_LIMIT_MS = 30 * 60 * 1000;   // auto-logout after 30 min without activity
let KEY = null, DATA = null, TAB = 'requests', FILTER = 'all', SEARCH = '';

function getKey() { try { return sessionStorage.getItem(KEY_SLOT); } catch (e) { return null; } }
function setKey(k) { try { k ? sessionStorage.setItem(KEY_SLOT, k) : sessionStorage.removeItem(KEY_SLOT); } catch (e) { } KEY = k; }

/* ---------- idle logout ---------- */
let lastActive = Date.now();
['click', 'keydown', 'mousemove', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
setInterval(() => { if (KEY && Date.now() - lastActive > IDLE_LIMIT_MS) { logout(); toast('Logged out after 30 min of inactivity'); } }, 30000);

function logout() { setKey(null); DATA = null; showLogin(); }

/* ---------- boot ---------- */
async function boot() {
  demoBanner('Demo admin key: <b>admin</b>');
  // Approve / reject links from the owner email (demo mode only — live mode links go to Apps Script)
  const d = param('decide');
  if (d) return handleDecideLink(d);
  KEY = getKey();
  if (!KEY) return showLogin();
  try { await load(); } catch (e) { setKey(null); showLogin(e.message); }
}

async function handleDecideLink(d) {
  const id = param('id'), t = param('t');
  const word = d === 'confirm' ? 'confirm' : 'reject';
  $('#app').innerHTML = `<div class="login card pad" style="text-align:center">
    <h2 style="margin-bottom:10px">${word === 'confirm' ? 'Confirm' : 'Reject'} request?</h2>
    <p class="muted">Request <b>${esc(id)}</b></p>
    <button class="btn ${word === 'confirm' ? 'ok' : 'bad solid'} block" id="go">Yes, ${word}</button>
    <p class="small" style="margin-top:14px"><a href="admin.html">Open admin panel instead</a></p></div>`;
  $('#go').onclick = async () => {
    try {
      const r = await API.call('decide', { id, token: t, decision: d });
      $('#app').innerHTML = `<div class="login card pad" style="text-align:center"><div style="font-size:40px">${r.booking.status === 'confirmed' ? '✅' : '🚫'}</div>
        <h2>${r.already ? 'Already ' : ''}${esc(r.booking.status)}</h2>
        <p class="muted">${esc(r.booking.name)} · ${esc(fmtDate(r.booking.date))} ${fmtTime(r.booking.time)}</p>
        <p class="small">${r.already ? 'This request was handled earlier.' : (r.booking.status === 'confirmed' ? 'Confirmation email with receipt & QR sent to the customer.' : 'Customer has been informed.')}</p>
        <a class="btn" href="admin.html">Open admin panel</a></div>`;
    } catch (e) { toast(e.message, 'bad'); }
  };
}

function showLogin(err) {
  history.replaceState(null, '', 'admin.html');
  $('#app').innerHTML = `
    <form class="login card pad" id="loginForm" autocomplete="off">
      <h2 style="margin-bottom:6px">Admin login</h2>
      <p class="small muted" style="margin-top:0">Enter your secret admin key.</p>
      <div class="field"><input class="input" type="password" id="key" autocomplete="current-password" placeholder="Admin key" required></div>
      ${err ? '<p class="small" style="color:var(--bad)">' + esc(err) + '</p>' : ''}
      <button class="btn primary block">Log in</button>
    </form>`;
  $('#key').focus();
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const k = $('#key').value;
    const btn = $('#loginForm button'); btn.disabled = true; btn.textContent = 'Checking…';
    try {
      await API.call('admin.ping', { key: k });
      setKey(k); lastActive = Date.now();
      await load();
    } catch (er) { showLogin(er.message); }
  };
}

async function load() {
  DATA = await API.call('admin.load', { key: KEY });
  render();
}

async function act(action, payload, okMsg) {
  try {
    const r = await API.call(action, Object.assign({ key: KEY }, payload));
    if (okMsg) toast(okMsg, 'ok');
    await load();
    return r;
  } catch (e) {
    if (/admin key|locked/i.test(e.message)) { logout(); }
    toast(e.message, 'bad');
    throw e;
  }
}

/* ---------- layout ---------- */
const TABS = [
  ['requests', 'Requests'], ['bookings', 'All bookings'], ['txns', 'Transactions'],
  ['new', 'New receipt'], ['services', 'Services & prices'], ['settings', 'Settings']
];

function render() {
  const S = DATA.config.settings;
  const pending = DATA.bookings.filter(b => b.status === 'pending').length;
  const tabs = API.demo ? TABS.concat([['outbox', 'Outbox (demo)']]) : TABS;
  $('#app').innerHTML = `
    <div class="admin-top">
      <div class="brand"><span class="dot">✦</span>${esc(S.businessName)} <span class="muted small" style="font-family:var(--sans);font-weight:500">admin</span></div>
      <div style="display:flex;gap:8px">
        <a class="btn sm" href="index.html" target="_blank" rel="noopener">View site ↗</a>
        <button class="btn sm" id="refresh">Refresh</button>
        <button class="btn sm" id="logout">Log out</button>
      </div>
    </div>
    <nav class="tabs">${tabs.map(([k, l]) => `<button class="tab ${TAB === k ? 'on' : ''}" data-tab="${k}">${l}${k === 'requests' && pending ? '<span class="cnt">' + pending + '</span>' : ''}</button>`).join('')}</nav>
    <div id="pane"></div>`;
  $$('.tab').forEach(t => t.onclick = () => { TAB = t.dataset.tab; render(); });
  $('#logout').onclick = logout;
  $('#refresh').onclick = () => load().then(() => toast('Refreshed'));
  ({ requests: paneRequests, bookings: paneBookings, txns: paneTxns, new: paneNew, services: paneServices, settings: paneSettings, outbox: paneOutbox }[TAB] || paneRequests)();
}

function badge(s) { return `<span class="badge b-${esc(s)}">${esc(s)}</span>`; }
function when(b) { return b.date ? esc(fmtDate(b.date)) + ', ' + fmtTime(b.time) : '<span class="muted">—</span>'; }
function what(b) { return esc(b.serviceName) + (b.tierLabel ? ' · ' + esc(b.tierLabel) : ''); }
function bookingById(id) { return DATA.bookings.find(b => b.id === id); }

/* ---------- Requests ---------- */
function paneRequests() {
  const list = DATA.bookings.filter(b => b.status === 'pending').sort((a, b) => (a.date + a.time) < (b.date + b.time) ? -1 : 1);
  $('#pane').innerHTML = list.length ? list.map(b => `
    <div class="card req">
      <div>
        <div class="who">${esc(b.name)} <span class="muted small mono">${esc(b.id)}</span>
          ${core_isExpired(b, DATA.config.settings, new Date()) ? '<span class="badge b-rejected" title="Older than the expiry limit — the slot is free for others again">expired</span>' : ''}</div>
        <div class="meta">${what(b)} · <b>${money(b.price)}</b></div>
        <div class="meta">📅 ${when(b)} · Topic: ${esc(b.topic)}</div>
        <div class="meta">✉ ${esc(b.email)}${b.phone ? ' · 📞 ' + esc(b.phone) : ''}</div>
        ${b.notes ? '<div class="meta">📝 ' + esc(b.notes) + '</div>' : ''}
      </div>
      <div class="acts">
        <button class="btn ok" data-a="confirm" data-id="${esc(b.id)}">Confirm</button>
        <button class="btn bad" data-a="reject" data-id="${esc(b.id)}">Reject</button>
      </div>
    </div>`).join('') : '<div class="card empty">No pending requests 🎉</div>';
  $$('#pane [data-a]').forEach(btn => btn.onclick = () => {
    const confirmIt = btn.dataset.a === 'confirm';
    if (!confirmIt && !confirm('Reject this request? The customer will get an email.')) return;
    act('admin.setStatus', { id: btn.dataset.id, status: confirmIt ? 'confirmed' : 'rejected' },
      confirmIt ? 'Confirmed — receipt with QR emailed' : 'Rejected — customer informed');
  });
}

/* ---------- All bookings ---------- */
function paneBookings() {
  const today = core_dateStr(new Date());
  let list = DATA.bookings.slice();
  if (FILTER === 'upcoming') list = list.filter(b => b.date >= today && ['pending', 'confirmed'].includes(b.status)).sort((a, b) => (a.date + a.time) < (b.date + b.time) ? -1 : 1);
  else if (FILTER === 'unpaid') list = list.filter(b => b.status === 'confirmed' && b.payment !== 'paid');
  else if (FILTER !== 'all') list = list.filter(b => b.status === FILTER);
  if (SEARCH) { const q = SEARCH.toLowerCase(); list = list.filter(b => [b.id, b.name, b.email, b.phone, b.serviceName, b.topic].join(' ').toLowerCase().includes(q)); }

  $('#pane').innerHTML = `
    <div class="toolbar">
      <select class="input" id="filter">
        ${[['all', 'All'], ['upcoming', 'Upcoming'], ['unpaid', 'Confirmed · unpaid'], ['pending', 'Pending'], ['confirmed', 'Confirmed'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']]
          .map(([v, l]) => `<option value="${v}" ${FILTER === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <input class="input" id="search" placeholder="Search name, email, ID…" value="${esc(SEARCH)}">
      <span class="muted small">${list.length} result${list.length === 1 ? '' : 's'}</span>
    </div>
    <div class="card tablewrap">${list.length ? `
      <table class="t"><thead><tr><th>Receipt</th><th>Customer</th><th>Service</th><th>When</th><th>Amount</th><th>Status</th><th>Payment</th><th></th></tr></thead><tbody>
      ${list.map(b => `<tr>
        <td class="mono">${esc(b.id)}<br><span class="muted">${b.source === 'manual' ? 'manual' : 'web'}</span></td>
        <td><b>${esc(b.name)}</b><br><span class="muted">${esc(b.email || '')}</span>${b.phone ? '<br><span class="muted">' + esc(b.phone) + '</span>' : ''}</td>
        <td>${what(b)}${b.topic ? '<br><span class="muted">' + esc(b.topic) + '</span>' : ''}</td>
        <td>${when(b)}</td>
        <td><b>${money(b.price)}</b></td>
        <td>${badge(b.status)}</td>
        <td>${badge(b.payment)}${b.txnRef ? '<br><span class="muted mono">' + esc(b.txnRef) + '</span>' : ''}</td>
        <td><div class="acts">
          <a class="btn sm" href="${esc(receiptUrl(b.id, b.token))}" target="_blank" rel="noopener">Receipt</a>
          <button class="btn sm" data-a="copy" data-id="${esc(b.id)}">Copy link</button>
          ${b.status === 'pending' ? `<button class="btn sm ok" data-a="confirm" data-id="${esc(b.id)}">Confirm</button>` : ''}
          ${b.status === 'confirmed' && b.payment !== 'paid' ? `<button class="btn sm ok" data-a="paid" data-id="${esc(b.id)}">Mark paid</button>` : ''}
          ${b.payment === 'paid' ? `<button class="btn sm" data-a="unpaid" data-id="${esc(b.id)}">Undo paid</button>` : ''}
          ${b.email && b.status !== 'pending' ? `<button class="btn sm" data-a="resend" data-id="${esc(b.id)}">Resend email</button>` : ''}
          ${['pending', 'confirmed'].includes(b.status) ? `<button class="btn sm bad" data-a="cancel" data-id="${esc(b.id)}">Cancel</button>` : ''}
          <button class="btn sm bad" data-a="delete" data-id="${esc(b.id)}">Delete</button>
        </div></td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">Nothing here yet.</div>'}</div>`;

  $('#filter').onchange = e => { FILTER = e.target.value; paneBookings(); };
  $('#search').oninput = e => { SEARCH = e.target.value; clearTimeout(window._st); window._st = setTimeout(() => { paneBookings(); const s = $('#search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 250); };
  $$('#pane [data-a]').forEach(btn => btn.onclick = () => rowAction(btn.dataset.a, btn.dataset.id));
}

async function rowAction(a, id) {
  const b = bookingById(id);
  if (a === 'copy') {
    try { await navigator.clipboard.writeText(receiptUrl(b.id, b.token)); toast('Receipt link copied'); }
    catch (e) { prompt('Copy this link:', receiptUrl(b.id, b.token)); }
  }
  if (a === 'confirm') act('admin.setStatus', { id, status: 'confirmed' }, 'Confirmed — receipt emailed');
  if (a === 'paid') openPayDialog(b);
  if (a === 'unpaid' && confirm('Mark this receipt as UNPAID again?')) act('admin.setPayment', { id, paid: false }, 'Marked unpaid');
  if (a === 'resend') act('admin.resend', { id }, 'Email sent again');
  if (a === 'cancel' && confirm('Cancel this booking? The customer will get an email and the slot opens up again.')) act('admin.setStatus', { id, status: 'cancelled' }, 'Booking cancelled');
  if (a === 'delete' && confirm('Delete ' + id + ' permanently? This cannot be undone.')) act('admin.delete', { id }, 'Deleted');
}

function openPayDialog(b) {
  const dlg = $('#payDlg');
  $('#payInfo').textContent = b.id + ' · ' + b.name + ' · ' + money(b.price);
  $('#payRef').value = ''; $('#payMethod').value = 'UPI'; $('#payNotify').checked = !!b.email;
  dlg.returnValue = '';
  dlg.showModal();
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    act('admin.setPayment', { id: b.id, paid: true, method: $('#payMethod').value, txnRef: $('#payRef').value.trim(), notify: $('#payNotify').checked },
      'Payment recorded ✔');
  };
}

/* ---------- Transactions ---------- */
function paneTxns() {
  const paid = DATA.bookings.filter(b => b.payment === 'paid').sort((a, b) => a.paidAt < b.paidAt ? 1 : -1);
  const due = DATA.bookings.filter(b => b.status === 'confirmed' && b.payment !== 'paid');
  const now = new Date(), ym = now.getFullYear() + '-' + core_pad(now.getMonth() + 1);
  const monthKey = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + core_pad(d.getMonth() + 1); };
  const sum = a => a.reduce((s, b) => s + Number(b.price || 0), 0);
  const thisMonth = paid.filter(b => monthKey(b.paidAt) === ym);
  $('#pane').innerHTML = `
    <div class="tiles">
      <div class="card tile"><div class="k">Received · this month</div><div class="v">${money(sum(thisMonth))}</div><div class="small muted">${thisMonth.length} payments</div></div>
      <div class="card tile"><div class="k">Received · all time</div><div class="v">${money(sum(paid))}</div><div class="small muted">${paid.length} payments</div></div>
      <div class="card tile"><div class="k">Pending dues</div><div class="v" style="color:var(--warn)">${money(sum(due))}</div><div class="small muted">${due.length} confirmed, unpaid</div></div>
    </div>
    <div class="toolbar"><button class="btn sm" id="csv">Export CSV</button></div>
    <div class="card tablewrap">${paid.length ? `
      <table class="t"><thead><tr><th>Paid on</th><th>Receipt</th><th>Customer</th><th>For</th><th>Method</th><th>Ref / UTR</th><th>Amount</th></tr></thead><tbody>
      ${paid.map(b => `<tr><td>${esc(fmtStamp(b.paidAt))}</td><td class="mono">${esc(b.id)}</td><td>${esc(b.name)}</td><td>${what(b)}</td>
        <td>${esc(b.payMethod)}</td><td class="mono">${esc(b.txnRef || '—')}</td><td><b>${money(b.price)}</b></td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">No payments recorded yet. Use “Mark paid” in All bookings.</div>'}</div>`;
  $('#csv').onclick = () => {
    const cols = ['id', 'paidAt', 'name', 'email', 'phone', 'serviceName', 'tierLabel', 'topic', 'date', 'time', 'price', 'payMethod', 'txnRef', 'status', 'payment'];
    const rows = [cols].concat(DATA.bookings.map(b => cols.map(c => b[c] == null ? '' : String(b[c]))));
    const csv = rows.map(r => r.map(v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = 'bookings-' + core_dateStr(new Date()) + '.csv';
    a.click();
  };
}

/* ---------- Manual receipt ---------- */
function paneNew() {
  const svcOpts = DATA.config.services.map(s => s.tiers.map(t => `<option value="${esc(s.name)}|${esc(t.label)}|${t.price}">${esc(s.name)} — ${esc(t.label)} (${money(t.price)})</option>`).join('')).join('');
  $('#pane').innerHTML = `
    <div class="card pad" style="max-width:720px">
      <h3 style="margin-bottom:4px">Create a receipt</h3>
      <p class="small muted" style="margin-top:0">For any product or service — offline sessions, consulting, a PCB, anything. You get a receipt link with a UPI QR.</p>
      <div class="field"><label class="f" for="nPreset">Quick fill from a service (optional)</label>
        <select class="input" id="nPreset"><option value="">— Custom item —</option>${svcOpts}</select></div>
      <div class="row">
        <div class="field"><label class="f" for="nItem">Item / service *</label><input class="input" id="nItem" maxlength="120"></div>
        <div class="field"><label class="f" for="nVariant">Variant / duration</label><input class="input" id="nVariant" maxlength="60" placeholder="e.g. 2 hours, 1 unit"></div>
      </div>
      <div class="row">
        <div class="field"><label class="f" for="nAmount">Amount (₹) *</label><input class="input" id="nAmount" type="number" min="0" step="1"></div>
        <div class="field"><label class="f" for="nTopic">Topic / details</label><input class="input" id="nTopic" maxlength="120"></div>
      </div>
      <div class="row">
        <div class="field"><label class="f" for="nName">Customer name *</label><input class="input" id="nName" maxlength="80"></div>
        <div class="field"><label class="f" for="nPhone">Phone</label><input class="input" id="nPhone" maxlength="20"></div>
      </div>
      <div class="field"><label class="f" for="nEmail">Customer email</label><input class="input" id="nEmail" type="email" maxlength="120"></div>
      <div class="row">
        <div class="field"><label class="f" for="nDate">Session date (optional)</label><input class="input" id="nDate" type="date"></div>
        <div class="field"><label class="f" for="nTime">Time (optional)</label><input class="input" id="nTime" type="time"></div>
      </div>
      <div class="field"><label class="f" for="nNotes">Note on receipt</label><textarea class="input" id="nNotes" maxlength="1000"></textarea></div>
      <label class="switch field"><input type="checkbox" id="nPaid"> Already paid</label>
      <div class="row hidden" id="nPaidRow">
        <div class="field"><label class="f" for="nMethod">Method</label><select class="input" id="nMethod"><option>UPI</option><option>Cash</option><option>Bank transfer</option><option>Card</option><option>Other</option></select></div>
        <div class="field"><label class="f" for="nRef">Ref / UTR</label><input class="input" id="nRef" maxlength="60"></div>
      </div>
      <label class="switch field"><input type="checkbox" id="nMail" checked> Email the receipt to the customer</label>
      <button class="btn primary" id="nCreate">Create receipt</button>
    </div>`;
  $('#nPreset').onchange = e => {
    if (!e.target.value) return;
    const [n, v, p] = e.target.value.split('|');
    $('#nItem').value = n; $('#nVariant').value = v; $('#nAmount').value = p;
  };
  $('#nPaid').onchange = e => $('#nPaidRow').classList.toggle('hidden', !e.target.checked);
  $('#nCreate').onclick = async () => {
    const btn = $('#nCreate'); btn.disabled = true;
    try {
      const r = await act('admin.manual', {
        item: $('#nItem').value, variant: $('#nVariant').value, amount: $('#nAmount').value === '' ? NaN : Number($('#nAmount').value),
        topic: $('#nTopic').value, name: $('#nName').value, phone: $('#nPhone').value, email: $('#nEmail').value,
        date: $('#nDate').value, time: $('#nTime').value, notes: $('#nNotes').value,
        paid: $('#nPaid').checked, method: $('#nMethod').value, txnRef: $('#nRef').value, sendEmail: $('#nMail').checked
      }, 'Receipt created');
      window.open(receiptUrl(r.booking.id, r.booking.token), '_blank', 'noopener');
    } catch (e) { btn.disabled = false; }
  };
}

/* ---------- Services editor ---------- */
let SVC_DRAFT = null;
function paneServices() {
  if (!SVC_DRAFT) SVC_DRAFT = core_clone(DATA.config.services);
  $('#pane').innerHTML = `
    <p class="small muted" style="margin-top:0">Each service can have several duration / price options. “What's included” (one point per line) is shown to customers, so a higher price can promise more.</p>
    <div id="svcList">${SVC_DRAFT.map((s, i) => `
      <div class="card svc-ed" data-i="${i}">
        <div class="hd">
          <div><label class="f">Icon</label><input class="input" data-k="icon" value="${esc(s.icon || '')}" maxlength="4"></div>
          <div><label class="f">Service name</label><input class="input" data-k="name" value="${esc(s.name)}" maxlength="60"></div>
          <div style="display:flex;gap:10px;align-items:center">
            <label class="switch"><input type="checkbox" data-k="active" ${s.active !== false ? 'checked' : ''}> Visible</label>
            <button class="btn sm bad" data-rm-svc="${i}">Remove</button>
          </div>
        </div>
        <div class="field"><label class="f">Short description</label><input class="input" data-k="desc" value="${esc(s.desc || '')}" maxlength="160"></div>
        <div class="field"><label class="f">Topics (comma separated)</label><input class="input" data-k="topics" value="${esc((s.topics || []).join(', '))}"></div>
        <label class="f">Duration / price options</label>
        ${(s.tiers || []).map((t, j) => `
          <div class="tier-ed" data-j="${j}">
            <div><label class="f small">Label</label><input class="input" data-t="label" value="${esc(t.label)}" maxlength="40"></div>
            <div><label class="f small">Minutes</label><input class="input" data-t="minutes" type="number" min="5" step="5" value="${esc(t.minutes)}"></div>
            <div><label class="f small">Price ₹</label><input class="input" data-t="price" type="number" min="0" value="${esc(t.price)}"></div>
            <div><label class="f small">What's included (one per line)</label><textarea class="input" data-t="content">${esc((t.content || []).join('\n'))}</textarea></div>
            <div><label class="f small">&nbsp;</label><button class="btn sm bad" data-rm-tier="${i}:${j}" title="Remove option">✕</button></div>
          </div>`).join('')}
        <button class="btn sm" data-add-tier="${i}">+ Add duration / price</button>
      </div>`).join('')}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn" id="addSvc">+ Add service</button>
      <button class="btn primary" id="saveSvc">Save services</button>
      <button class="btn" id="resetSvc">Discard changes</button>
    </div>`;
  const rerender = () => { SVC_DRAFT = collectServices(); paneServices(); };
  $$('[data-add-tier]').forEach(b => b.onclick = () => { const d = collectServices(); d[+b.dataset.addTier].tiers.push({ label: '', minutes: 60, price: 0, content: [] }); SVC_DRAFT = d; paneServices(); });
  $$('[data-rm-tier]').forEach(b => b.onclick = () => { const [i, j] = b.dataset.rmTier.split(':').map(Number); const d = collectServices(); d[i].tiers.splice(j, 1); SVC_DRAFT = d; paneServices(); });
  $$('[data-rm-svc]').forEach(b => b.onclick = () => { if (!confirm('Remove this service?')) return; const d = collectServices(); d.splice(+b.dataset.rmSvc, 1); SVC_DRAFT = d; paneServices(); });
  $('#addSvc').onclick = () => { const d = collectServices(); d.push({ name: 'New service', icon: '✨', active: true, desc: '', topics: [], tiers: [{ label: '1 hour', minutes: 60, price: 500, content: [] }] }); SVC_DRAFT = d; paneServices(); };
  $('#resetSvc').onclick = () => { SVC_DRAFT = null; paneServices(); };
  $('#saveSvc').onclick = async () => {
    const services = collectServices();
    try {
      await act('admin.saveConfig', { config: { settings: DATA.config.settings, services } }, 'Services saved — live on the site');
      SVC_DRAFT = null; TAB = 'services'; render();
    } catch (e) { SVC_DRAFT = services; }
  };
  void rerender;
}
function collectServices() {
  return $$('.svc-ed').map((el, i) => {
    const old = SVC_DRAFT[i] || {};
    const g = k => $('[data-k="' + k + '"]', el);
    return {
      id: old.id, icon: g('icon').value.trim(), name: g('name').value.trim(), desc: g('desc').value.trim(),
      active: g('active').checked,
      topics: g('topics').value.split(',').map(x => x.trim()).filter(Boolean),
      tiers: $$('.tier-ed', el).map((te, j) => ({
        id: (old.tiers && old.tiers[j] && old.tiers[j].id) || undefined,
        label: $('[data-t="label"]', te).value.trim(),
        minutes: Number($('[data-t="minutes"]', te).value),
        price: Number($('[data-t="price"]', te).value),
        content: $('[data-t="content"]', te).value.split('\n').map(x => x.trim()).filter(Boolean)
      }))
    };
  });
}

/* ---------- Settings ---------- */
function paneSettings() {
  const S = DATA.config.settings;
  const dn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const f = (k, label, extra) => `<div class="field"><label class="f" for="st_${k}">${label}</label><input class="input" id="st_${k}" value="${esc(S[k] == null ? '' : S[k])}" ${extra || ''}></div>`;
  $('#pane').innerHTML = `
    <div class="card pad" style="max-width:760px;margin-bottom:16px">
      <h3 style="margin-bottom:14px">Business &amp; payment</h3>
      <div class="row">${f('businessName', 'Business / brand name')}${f('ownerName', 'Your name')}</div>
      ${f('tagline', 'Headline on booking page')}
      <div class="row">${f('upiId', 'UPI ID (QR pays to this)', 'placeholder="name@okaxis"')}${f('payeeName', 'Payee name shown in UPI app')}</div>
      <div class="row">${f('ownerEmail', 'Your email (booking requests come here)', 'type="email"')}${f('siteUrl', 'Website URL (GitHub Pages)', 'placeholder="https://username.github.io/sessions"')}</div>
      <label class="switch field"><input type="checkbox" id="st_qrWithAmount" ${S.qrWithAmount ? 'checked' : ''}> Put the amount inside the QR</label>
      <p class="small muted" style="margin:-8px 0 14px">Keep this <b>off</b> for a personal UPI ID: Google Pay / PhonePe often decline “for security reasons” when a personal QR has a pre-filled amount. Turn it on once you use a business / merchant UPI ID.</p>
      <div class="field"><label class="f" for="st_receiptNote">Note printed on receipts</label><textarea class="input" id="st_receiptNote">${esc(S.receiptNote || '')}</textarea></div>
    </div>
    <div class="card pad" style="max-width:760px;margin-bottom:16px">
      <h3 style="margin-bottom:6px">Weekly slots</h3>
      <p class="small muted" style="margin-top:0">Start times customers can pick, 24-hour format, comma separated. Leave empty for a day off. Longer sessions automatically block overlapping slots.</p>
      <div class="days">${dn.map((d, i) => `<label class="f" style="margin:0" for="day${i}">${d}</label><input class="input" id="day${i}" value="${esc((S.slotsByDay[String(i)] || []).join(', '))}" placeholder="e.g. 10:00, 14:30, 18:00">`).join('')}</div>
      <div class="row" style="margin-top:16px">${f('windowDays', 'Show how many days ahead', 'type="number" min="1" max="90"')}${f('minNoticeHours', 'Minimum notice (hours)', 'type="number" min="0"')}</div>
    </div>
    <div class="card pad" style="max-width:760px;margin-bottom:16px">
      <h3 style="margin-bottom:6px">Spam protection</h3>
      <p class="small muted" style="margin-top:0">Hidden bot-trap field, minimum fill time and a burst limit are always on. These limits you can tune:</p>
      <div class="row">${f('maxPendingPerEmail', 'Max unconfirmed requests per email', 'type="number" min="1" max="20"')}${f('maxRequestsPerDay', 'Max new requests per day (whole site)', 'type="number" min="1" max="500"')}</div>
      ${f('pendingExpiryHours', 'Unconfirmed requests stop holding the slot after (hours)', 'type="number" min="1" max="720"')}
    </div>
    <button class="btn primary" id="saveSet">Save settings</button>
    ${API.demo ? '<button class="btn bad" id="resetDemo" style="margin-left:8px">Reset demo data</button>' : ''}`;
  $('#saveSet').onclick = () => {
    const ns = Object.assign({}, S);
    ['businessName', 'ownerName', 'tagline', 'upiId', 'payeeName', 'ownerEmail', 'siteUrl', 'receiptNote', 'windowDays', 'minNoticeHours', 'maxPendingPerEmail', 'maxRequestsPerDay', 'pendingExpiryHours']
      .forEach(k => { ns[k] = $('#st_' + k).value.trim(); });
    ns.siteUrl = ns.siteUrl.replace(/\/+$/, '');
    ns.qrWithAmount = $('#st_qrWithAmount').checked;
    ns.slotsByDay = {};
    for (let i = 0; i < 7; i++) ns.slotsByDay[String(i)] = $('#day' + i).value.split(',').map(x => x.trim()).filter(Boolean);
    act('admin.saveConfig', { config: { settings: ns, services: DATA.config.services } }, 'Settings saved').catch(() => { });
  };
  if ($('#resetDemo')) $('#resetDemo').onclick = () => { if (confirm('Erase all demo bookings, settings and emails in this browser?')) { API.resetDemo(); location.reload(); } };
}

/* ---------- Outbox (demo only) ---------- */
function paneOutbox() {
  const mails = API.outbox();
  $('#pane').innerHTML = `
    <p class="small muted" style="margin-top:0">In demo mode emails aren't really sent — this is what would go out. Links inside work.</p>
    ${mails.length ? '<button class="btn sm" id="clrOut" style="margin-bottom:14px">Clear outbox</button>' : ''}
    ${mails.length ? mails.map(m => `
      <div class="card mail"><div class="mh"><b>To:</b> ${esc(m.to)} · <span class="muted">${esc(fmtStamp(m.at))}</span><br><b>${esc(m.subject)}</b></div>
      <div class="mb">${m.html}</div></div>`).join('') : '<div class="card empty">No emails yet. Make a booking on the site.</div>'}`;
  if ($('#clrOut')) $('#clrOut').onclick = () => { API.clearOutbox(); paneOutbox(); };
}

boot();
