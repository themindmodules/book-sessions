/* booking.js — customer booking flow */
let CAT = null;
const T0 = Date.now();   // spam check: time spent on the page before submitting
const st = { svc: null, tier: null, topic: '', topicCustom: false, date: null, time: null };

const svc = () => CAT && CAT.services.find(s => s.id === st.svc);
const tier = () => { const s = svc(); return s && s.tiers.find(t => t.id === st.tier); };
const minutes = () => (tier() ? Number(tier().minutes) : 60);

async function boot() {
  demoBanner('Admin panel: <a href="admin.html">admin.html</a> (key: <b>admin</b>)');
  $('#trackLink').onclick = e => {
    e.preventDefault();
    const v = prompt('Paste the receipt / tracking link from your email:');
    if (v && /receipt\.html\?/.test(v)) location.href = v;
  };
  try {
    CAT = await API.call('catalog');
  } catch (e) {
    $('#app').innerHTML = '<div class="card pad empty">Could not load services.<br><span class="small">' + esc(e.message) + '</span></div>';
    return;
  }
  const S = CAT.settings;
  document.title = S.businessName + ' — Book a session';
  $('#brand').textContent = S.businessName;
  renderShell();
  renderAll();
}

function renderShell() {
  const S = CAT.settings;
  $('#app').innerHTML = `
    <section class="hero">
      <h1>${esc(S.tagline || 'Book a session')}</h1>
      <p>Pick what you need, choose a time that works, and I'll confirm it personally. You'll get a receipt with a UPI QR by email.</p>
    </section>
    <div class="layout">
      <div>
        <section class="step" id="s1">
          <div class="step-h"><span class="step-n">1</span><h2>What do you need?</h2></div>
          <div class="grid g3" id="services"></div>
        </section>
        <section class="step" id="s2">
          <div class="step-h"><span class="step-n">2</span><h2>Choose duration &amp; price</h2></div>
          <div class="grid g2" id="tiers"></div>
        </section>
        <section class="step" id="s3">
          <div class="step-h"><span class="step-n">3</span><h2>Topic</h2></div>
          <div class="chips" id="topics"></div>
          <input class="input hidden" id="topicOther" placeholder="Describe your topic in a few words" maxlength="120" style="margin-top:10px">
        </section>
        <section class="step" id="s4">
          <div class="step-h"><span class="step-n">4</span><h2>Pick a slot</h2></div>
          <div class="dates" id="dates"></div>
          <div class="times" id="times"></div>
        </section>
        <section class="step" id="s5">
          <div class="step-h"><span class="step-n">5</span><h2>Your details</h2></div>
          <div class="card pad">
            <div class="row">
              <div class="field"><label class="f" for="name">Full name *</label><input class="input" id="name" autocomplete="name" maxlength="80"></div>
              <div class="field"><label class="f" for="phone">Phone / WhatsApp</label><input class="input" id="phone" autocomplete="tel" maxlength="20"></div>
            </div>
            <div class="field"><label class="f" for="email">Email * <span class="muted">(confirmation &amp; receipt come here)</span></label><input class="input" id="email" type="email" autocomplete="email" maxlength="120"></div>
            <div class="hp" aria-hidden="true"><label for="website">Website</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
            <div class="field" style="margin:0"><label class="f" for="notes">Anything I should know beforehand?</label><textarea class="input" id="notes" maxlength="1000" placeholder="Your background, what you want to get out of this session…"></textarea></div>
          </div>
        </section>
      </div>
      <aside class="summary card pad" id="summary"></aside>
    </div>`;
  $('#topicOther').addEventListener('input', e => { st.topic = e.target.value.trim(); renderSummary(); });
}

function renderAll() {
  renderServices(); renderTiers(); renderTopics(); renderDates(); renderTimes(); renderSummary();
  $('#s2').classList.toggle('locked', !st.svc);
  $('#s3').classList.toggle('locked', !st.tier);
  $('#s4').classList.toggle('locked', !st.tier);
  $('#s5').classList.toggle('locked', !st.time);
}

function renderServices() {
  $('#services').innerHTML = CAT.services.map(s => {
    const min = Math.min.apply(null, s.tiers.map(t => Number(t.price)));
    return `<button class="opt ${st.svc === s.id ? 'sel' : ''}" data-id="${esc(s.id)}">
      <div class="ic">${esc(s.icon || '✦')}</div><h3>${esc(s.name)}</h3><p>${esc(s.desc || '')}</p>
      <div class="from">from ${money(min)}</div></button>`;
  }).join('') || '<p class="muted">No services available right now.</p>';
  $$('#services .opt').forEach(b => b.onclick = () => {
    if (st.svc === b.dataset.id) return;
    Object.assign(st, { svc: b.dataset.id, tier: null, topic: '', topicCustom: false, time: null });
    $('#topicOther').value = '';
    renderAll();
    setTimeout(() => $('#s2').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  });
}

function renderTiers() {
  const s = svc();
  if (!s) { $('#tiers').innerHTML = '<p class="muted small">Choose a service first.</p>'; return; }
  $('#tiers').innerHTML = s.tiers.map(t => `
    <button class="opt tier ${st.tier === t.id ? 'sel' : ''}" data-id="${esc(t.id)}">
      <div class="top"><span class="lbl">${esc(t.label)}</span><span class="price">${money(t.price)}</span></div>
      <ul>${(t.content || []).map(c => '<li>' + esc(c) + '</li>').join('')}</ul>
    </button>`).join('');
  $$('#tiers .opt').forEach(b => b.onclick = () => {
    st.tier = b.dataset.id;
    // keep chosen time only if still free for the new duration
    if (st.time && slotStatus(st.date, st.time) !== 'ok') st.time = null;
    renderAll();
  });
}

function renderTopics() {
  const s = svc();
  if (!s) { $('#topics').innerHTML = ''; return; }
  const list = (s.topics || []).concat(['Something else']);
  $('#topics').innerHTML = list.map(t => {
    const isOther = t === 'Something else';
    const sel = isOther ? st.topicCustom : (!st.topicCustom && st.topic === t);
    return `<button class="chip ${sel ? 'sel' : ''}" data-t="${esc(t)}" data-other="${isOther ? 1 : ''}">${esc(t)}</button>`;
  }).join('');
  $('#topicOther').classList.toggle('hidden', !st.topicCustom);
  $$('#topics .chip').forEach(c => c.onclick = () => {
    if (c.dataset.other) { st.topicCustom = true; st.topic = $('#topicOther').value.trim(); setTimeout(() => $('#topicOther').focus(), 0); }
    else { st.topicCustom = false; st.topic = c.dataset.t; }
    renderTopics(); renderSummary();
  });
}

function slotStatus(date, time) {
  return core_slotStatus(CAT.settings, CAT.busy, date, time, minutes(), new Date());
}
function daySlots(date) {
  const d = core_parseDate(date);
  return (CAT.settings.slotsByDay[String(d.getDay())] || []);
}

function renderDates() {
  const S = CAT.settings, now = new Date();
  const out = [];
  for (let i = 0; i < Number(S.windowDays || 14); i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const ds = core_dateStr(d);
    const free = daySlots(ds).filter(t => slotStatus(ds, t) === 'ok').length;
    out.push({ ds, d, free });
  }
  if (!st.date || !out.some(o => o.ds === st.date && o.free)) {
    const first = out.find(o => o.free);
    st.date = first ? first.ds : null;
  }
  const dn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], mn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  $('#dates').innerHTML = out.map(o => `
    <button class="date ${st.date === o.ds ? 'sel' : ''}" data-d="${o.ds}" ${o.free ? '' : 'disabled'} title="${o.free ? o.free + ' slots free' : 'No slots'}">
      <div class="d1">${dn[o.d.getDay()]}</div><div class="d2">${o.d.getDate()}</div><div class="d3">${mn[o.d.getMonth()]}</div>
    </button>`).join('');
  $$('#dates .date').forEach(b => b.onclick = () => { st.date = b.dataset.d; st.time = null; renderAll(); });
}

function renderTimes() {
  if (!st.date) { $('#times').innerHTML = '<p class="muted small">No free slots in the next few days. Please check back soon.</p>'; return; }
  const m = minutes();
  $('#times').innerHTML = daySlots(st.date).map(t => {
    const s = slotStatus(st.date, t);
    const end = core_toMin(t) + m;
    const endStr = core_pad(Math.floor(end / 60) % 24) + ':' + core_pad(end % 60);
    const sub = s === 'ok' ? 'to ' + fmtTime(endStr) : (s === 'busy' ? 'Booked' : 'Unavailable');
    return `<button class="time ${st.time === t ? 'sel' : ''}" data-t="${t}" ${s === 'ok' ? '' : 'disabled'}>${fmtTime(t)}<small>${sub}</small></button>`;
  }).join('');
  $$('#times .time').forEach(b => b.onclick = () => {
    st.time = b.dataset.t; renderAll();
    setTimeout(() => $('#s5').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  });
}

function renderSummary() {
  const s = svc(), t = tier();
  const ready = s && t && st.topic && st.date && st.time;
  $('#summary').innerHTML = `
    <h3>Your booking</h3>
    <div class="srow"><span>Service</span><span>${s ? esc(s.name) : '—'}</span></div>
    <div class="srow"><span>Duration</span><span>${t ? esc(t.label) : '—'}</span></div>
    <div class="srow"><span>Topic</span><span>${st.topic ? esc(st.topic) : '—'}</span></div>
    <div class="srow"><span>Date</span><span>${st.date && st.time ? esc(fmtDate(st.date)) : '—'}</span></div>
    <div class="srow"><span>Time</span><span>${st.time ? fmtTime(st.time) : '—'}</span></div>
    <div class="total"><span class="muted">Total</span><b>${t ? money(t.price) : '₹0'}</b></div>
    <button class="btn primary block" id="submit" ${ready ? '' : 'disabled'}>Request this slot</button>
    <p class="note">Your slot is held while I review it. Once confirmed you'll get an email with the receipt and a UPI QR to pay.</p>`;
  $('#submit').onclick = submit;
}

async function submit() {
  const name = $('#name').value.trim(), email = $('#email').value.trim();
  if (!name) { toast('Please enter your name', 'bad'); $('#name').focus(); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Please enter a valid email', 'bad'); $('#email').focus(); return; }
  const btn = $('#submit');
  btn.disabled = true; btn.textContent = 'Sending request…';
  try {
    const r = await API.call('book', {
      serviceId: st.svc, tierId: st.tier, topic: st.topic, date: st.date, time: st.time,
      name, email, phone: $('#phone').value.trim(), notes: $('#notes').value.trim(),
      website: $('#website').value, elapsed: Date.now() - T0
    });
    showSuccess(r, email);
  } catch (e) {
    toast(e.message, 'bad');
    btn.disabled = false; btn.textContent = 'Request this slot';
    try { CAT = await API.call('catalog'); st.time = null; renderAll(); } catch (_) { }
  }
}

function showSuccess(r, email) {
  const s = svc(), t = tier();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  $('#app').innerHTML = `
    <div class="success card pad">
      <div class="big">🎉</div>
      <h2>Request sent!</h2>
      <p class="muted">${esc(s.name)} · ${esc(t.label)} · ${esc(fmtDate(st.date))}, ${fmtTime(st.time)}</p>
      <div class="idbox">${esc(r.id)}</div>
      <p>I'll review it shortly. Once confirmed, you'll get an email at <b>${esc(email)}</b> with your receipt and a UPI QR for <b>${money(t.price)}</b>.</p>
      <p style="margin-top:22px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <a class="btn primary" href="${esc(receiptUrl(r.id, r.token))}">Track this request</a>
        <a class="btn" href="index.html">Book another</a>
      </p>
      <p class="small muted">Save the tracking link — it shows your receipt once confirmed.</p>
    </div>`;
}

boot();
