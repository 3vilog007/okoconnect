const app = document.getElementById('app'), nav = document.getElementById('nav');
if (!window.supabase) { app.innerHTML = '<p>No internet connection. Check your data and reload.</p>'; throw new Error('offline'); }
// The publishable key is safe to share: database rules control access.
const db = supabase.createClient('https://myznyxyjdwkvwvjigxqj.supabase.co', 'sb_publishable_f7xIf3mbshBgVKH0r0mgyw_ezG6JiPU');

// A password-reset link brings the visitor back here with a recovery sign-in.
let recovering = /type=recovery/.test(location.hash), appReady = false;
const linkFailed = /error_code=otp_expired|error=access_denied/.test(location.hash);
db.auth.onAuthStateChange?.(event => {
  if (event === 'PASSWORD_RECOVERY') { recovering = true; if (appReady) { tab = 'reset'; show(); } }
});
let user = null, me = null, fees = {}, tab = '', service = '', signup = false, joinAs = 'customer';
const SERVICES = {
  food: ['Food', '🍲'], gas: ['Cooking gas', '🔥'], parcel: ['Parcel', '📦'],
  powerbank: ['Power bank hire', '🔋'], solar: ['Solar gen hire', '☀️'], barber: ['Barber', '💈'],
  electrician: ['Electrician', '💡'], genrepair: ['Gen engineer', '⚙️'], mechanic: ['Mechanic', '🔧'], other: ['Other services', '✨']
};
const NAMES = Object.fromEntries(Object.entries(SERVICES).map(([k, s]) => [k, s[0]]));
const ICONS = Object.fromEntries(Object.entries(SERVICES).map(([k, s]) => [k, s[1]]));
const RIDER = ['food', 'gas', 'parcel'], HIRE = ['powerbank', 'solar'], FEES = ['food', 'gas', 'parcel'];
const CUSTOM_ICONS = ['✨', '💇', '🧺', '🖨️', '🧵', '🧹', '📸', '🎂', '🔨', '🚿', '📚', '🎵'];
const HINTS = { powerbank: 'e.g. Power bank, 1 day', solar: 'e.g. 500W solar gen, 1 day, or 1000W solar gen, 1 day', barber: 'e.g. Home haircut', electrician: 'e.g. Socket repair visit', genrepair: 'e.g. Generator servicing', mechanic: 'e.g. Engine check at your location', food: 'e.g. Jollof rice and chicken', gas: 'e.g. 12.5kg refill', other: 'e.g. Name of one job and its price' };
const NEED = { food: 'Note (optional)', gas: 'Note (optional)', parcel: 'What is in the parcel?', powerbank: 'When do you need it, and for how long?', solar: 'When do you need it, and what will it power?' };
const label = (o) => o.status === 'delivered' && !RIDER.includes(o.service) ? (HIRE.includes(o.service) ? 'Returned' : 'Completed')
  : o.status === 'picked' && HIRE.includes(o.service) ? 'On hire' : o.status === 'new' && !RIDER.includes(o.service) ? 'Waiting for provider' : STATUS[o.status];
const vIcon = v => esc(v.service === 'other' ? v.icon : ICONS[v.service]);
const vKind = v => esc(v.service === 'other' ? v.title : NAMES[v.service]);
const STATUS = { new: 'Waiting for vendor', accepted: 'Accepted', ready: 'Ready for rider', picked: 'On the way', delivered: 'Delivered', cancelled: 'Cancelled' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₦' + Number(n).toLocaleString('en-NG');
const $ = id => document.getElementById(id);
const val = id => $(id).value.trim();

function say(text) {
  const m = $('msg'); m.textContent = text; m.style.display = 'block';
  clearTimeout(say.t); say.t = setTimeout(() => m.style.display = 'none', 4000);
}
// Run a database request; show any error to the user.
async function run(q) {
  const { data, error } = await q;
  if (error) { say(error.message); throw error; }
  return data;
}

async function start() {
  const { data } = await db.auth.getSession();
  user = data.session?.user || null;
  me = user ? await run(db.from('profiles').select('*').eq('id', user.id).single()) : null;
  fees = await run(db.from('settings').select('*').eq('id', 1).single());
  if (me) { setInterval(checkStatus, 60000); document.addEventListener('visibilitychange', checkStatus); }
  appReady = true;
  if (me && me.status && me.status !== 'active') return showBlocked();
  $('who').textContent = me ? (me.full_name || 'My account') : '';
  $('bell').hidden = !me;
  tab = !me ? 'home' : me.role === 'customer' ? 'home' : 'work';
  if (me) {
    db.channel('orders').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, liveUpdate).subscribe();
    loadNotices().catch(e => console.error(e));
    db.channel('news').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'announcements' }, async p => {
      await loadNotices(); say('📢 ' + p.new.title);
    }).subscribe();
    // Keep this phone's notification address linked to whoever is signed in.
    if (me.role === 'rider' && me.approved && wasSharing()) startSharing();
    if (canPush() && Notification.permission === 'granted') navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => s && savePush(s)).catch(e => console.error(e));
    if (new URLSearchParams(location.search).has('news')) { tab = 'news'; }
    if (recovering) tab = 'reset';
    // Reload on (re)connect so no comment is missed while the phone was asleep.
    db.channel('chat').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, newMessage)
      .subscribe(s => { if (s === 'SUBSCRIBED' && $('chat')) loadChat(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && $('chat')) loadChat(); });
  }
  show();
}
// Refresh order lists live, but never while someone is typing.
function liveUpdate() {
  if ((tab === 'orders' || tab === 'work') && !app.contains(document.activeElement?.closest?.('input,textarea,select')) && !app.querySelector('details[open]')) show();
}

function show() {
  drawNav();
  if (tab !== 'track') stopTracking();
  ({ home, orders, work, account, community, news, track, reset })[tab]().catch(e => console.error(e));
}
function drawNav() {
  const tabs = [['home', 'Order']];
  if (me) {
    tabs.push(['orders', 'My orders'], ['community', 'Community']);
    if (me.role !== 'customer') tabs.push(['work', { vendor: 'My business', rider: 'Jobs', admin: 'Admin' }[me.role]]);
  }
  tabs.push(['account', me ? 'Account' : 'Sign in']);
  nav.innerHTML = tabs.map(([k, t]) => `<button data-do="tab" data-v="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('');
}

/* ---------- Customer ---------- */
const SLIDES = [
  ['food', 'Hot food, brought to your door', 'Order from kitchens around Oko.', 'Order food'],
  ['gas', 'Cooking gas finished?', 'Get a refill delivered without leaving home.', 'Order gas'],
  ['parcel', 'Send it across town', 'A rider picks up your parcel and delivers it.', 'Send a parcel'],
  ['solar', 'No light? Keep going', 'Hire a solar gen, or a power bank with your MOPO ID.', 'Hire a solar gen'],
  ['electrician', 'Something needs fixing?', 'Book electricians, mechanics and gen engineers.', 'Book an electrician']
];
const sparkles = Array.from({ length: 28 }, (_, i) =>
  `<span style="left:${(i * 37) % 100}%;top:${(i * 53) % 92}%;animation-delay:${(i % 9) * .35}s;font-size:${9 + (i % 4) * 5}px">✦</span>`).join('');
// Decorative 3D shapes, drawn as vectors so they stay sharp and light.
const SHAPES = {
  cube: '<path fill="#ffe08a" d="M50 6 92 28 50 50 8 28Z"/><path fill="#f2a900" d="M8 28 50 50 50 96 8 73Z"/><path fill="#b97700" d="M92 28 50 50 50 96 92 73Z"/>',
  ball: '<defs><radialGradient id="gb" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#ff8fc7"/><stop offset="1" stop-color="#7a1f6b"/></radialGradient></defs><circle cx="50" cy="50" r="44" fill="url(#gb)"/>',
  ring: '<defs><linearGradient id="gr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ffcf0"/><stop offset="1" stop-color="#2464d6"/></linearGradient></defs><ellipse cx="50" cy="50" rx="38" ry="27" fill="none" stroke="url(#gr)" stroke-width="17"/><path d="M15 43C20 30 40 23 58 24" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="4" stroke-linecap="round"/>',
  cone: '<path fill="#c9b6ff" d="M50 6 12 76Q30 92 50 92Z"/><path fill="#6a48c9" d="M50 6 88 76Q70 92 50 92Z"/>'
};
const shapes = ['cube', 'ball', 'ring', 'cone', 'ball', 'cube'].map((k, i) => `<svg class="shape p${i}" viewBox="0 0 100 100">${SHAPES[k]}</svg>`).join('');
const chip = k => `<button class="chip" data-do="service" data-v="${k}">${ICONS[k]} ${NAMES[k]}</button>`;
// Each row is written twice so the scrolling loop has no gap.
const marquee = (keys, back) => `<div class="marquee ${back ? 'back' : ''}"><div>${keys.map(chip).join('').repeat(2)}</div></div>`;
let slideTimer;

async function home() {
  clearInterval(slideTimer);
  const vendors = (await run(db.from('vendors').select('*, items(*)').eq('is_open', true).order('business_name')))
    .filter(v => v.items.some(i => i.available));
  const rated = await run(db.rpc('vendor_ratings'));
  ratings = Object.fromEntries((Array.isArray(rated) ? rated : []).map(r => [r.id, r]));
  if (tab !== 'home') return;
  const shopCard = v => `<button class="shop" data-do="shop" data-v="${v.id}" data-id="${v.service}"
      data-text="${esc([v.business_name, v.address, NAMES[v.service], v.title, v.description, ...v.items.map(i => i.name)].join(' ').toLowerCase())}">
    <i>${vIcon(v)}</i><span><b>${esc(v.business_name)}</b><br><span class="m" style="padding:0">${vKind(v)} · from ${money(Math.min(...v.items.filter(i => i.available).map(i => i.price)))}</span><br>${badge(ratings[v.id]?.reviews, ratings[v.id]?.stars)}</span></button>`;
  const joinCard = (role, icon, title, text) => `<button class="shop" data-do="join" data-v="${role}" data-text="${(title + ' ' + text).toLowerCase()}">
    <i>${icon}</i><span><b>${title}</b><br><span class="m" style="padding:0">${text}</span></span></button>`;
  const joins = me ? '' : joinCard('vendor', '🍛', 'Sell food or gas', 'List your shop') + joinCard('vendor', '🛠️', 'Offer a service', 'Barber, repairs, hire and more') + joinCard('rider', '🏍️', 'Ride with us', 'Earn by delivering');
  const rail = vendors.map(shopCard).join('') + joins;
  const list = vendors.filter(v => v.service === service);

  app.innerHTML = `<section class="hero ${me ? '' : 'full'}"><div class="slides">` +
    SLIDES.map(([k, title, text, cta], n) => `<div class="slide s${n}"><h1>${title}</h1><p>${text}</p>
      <button class="btn" data-do="service" data-v="${k}">${cta}</button><i aria-hidden="true">${ICONS[k]}</i></div>`).join('') +
    `</div><button class="arrow l" data-do="slide" data-v="-1" aria-label="Previous">‹</button><button class="arrow n" data-do="slide" data-v="1" aria-label="Next">›</button>
    ${me ? '' : `<div class="sparkles" aria-hidden="true">${sparkles}</div>`}
    <div class="shapes" aria-hidden="true">${shapes}</div>
    <div class="dots">${SLIDES.map((s, n) => `<button data-do="dot" data-v="${n}" aria-label="Slide ${n + 1}"></button>`).join('')}</div></section>
    <div class="search"><input id="q" type="search" placeholder="Search food, repairs, hire…" aria-label="Search"><button class="btn" data-do="search">Search</button></div>
    <div class="grid">${Object.keys(NAMES).map(k => `<button class="tile ${service === k ? 'on' : ''}" data-do="service" data-v="${k}"><i>${ICONS[k]}</i>${NAMES[k]}</button>`).join('')}</div>
    ${me ? '' : marquee(['food', 'gas', 'parcel', 'powerbank', 'solar']) + marquee(['barber', 'electrician', 'genrepair', 'mechanic', 'other'], true)}
    <div id="list"></div>
    ${me ? chatBox() : '<div class="card"><h3>💬 OkoConnect chat</h3><p class="m">Sign in to read and join the conversation.</p><button class="btn w" data-do="tab" data-v="account">Sign in to chat</button></div>'}
    ${rail ? `<h2 id="shops">${vendors.length ? 'Shops and services in Oko' : 'Join OkoConnect'}</h2><div class="rail">${rail}</div><p class="m" id="none" hidden>No shop matches your search.</p>` : ''}
    ${me ? '' : `<h2>How it works</h2><div class="steps">
      <div class="card"><i>🔎</i><h3>1. Choose</h3><p class="m">Pick a service or search for what you need.</p></div>
      <div class="card"><i>📝</i><h3>2. Order or book</h3><p class="m">Add your address and phone number.</p></div>
      <div class="card"><i>✅</i><h3>3. Get it done</h3><p class="m">Follow the status. Pay by cash or transfer.</p></div></div>
    <div class="banner"><h2>Got something to offer?</h2><p>Sell, repair, hire out or ride. Put your business on OkoConnect.</p>
      <button class="btn" data-do="join" data-v="vendor">List my business</button><button class="btn s" data-do="join" data-v="rider">Ride with us</button></div>`}`;

  setupSlides();
  if (me) loadChat().catch(e => console.error(e));
  app.querySelectorAll('.rail').forEach(dragScroll);
  $('q').addEventListener('input', filterShops);
  $('q').addEventListener('keydown', e => { if (e.key === 'Enter') actions.search(); });

  if (!service) return;
  if (service === 'parcel') return checkout();
  $('list').innerHTML = list.length ? list.map(v => `<div class="card" id="v-${v.id}"><h3>${vIcon(v)} ${esc(v.business_name)}</h3>${v.service === 'other' ? `<p><b>${esc(v.title)}</b></p><p>${esc(v.description)}</p>` : ''}<p class="m">${esc(v.address)}</p><p>${badge(ratings[v.id]?.reviews, ratings[v.id]?.stars)} <span class="m">${standing(ratings[v.id]?.reviews, ratings[v.id]?.stars).note}</span>${me ? ` <button class="link" data-do="member" data-v="${v.id}">Reviews</button>` : ''}</p>` +
    v.items.filter(i => i.available).map(i => `<div class="row"><span>${esc(i.name)}<br><b>${money(i.price)}</b></span>
      <input type="number" min="0" max="50" inputmode="numeric" placeholder="0" aria-label="Quantity of ${esc(i.name)}" data-vendor="${v.id}" data-item="${i.id}"></div>`).join('') +
    `<button class="btn w" data-do="choose" data-v="${v.id}">${RIDER.includes(service) ? 'Order from here' : 'Book this provider'}</button></div>`).join('')
    : `<div class="card"><p>No providers for ${NAMES[service].toLowerCase()} are open yet. Please check back soon.</p></div>`;
}

function filterShops() {
  const q = val('q').toLowerCase(), cards = [...app.querySelectorAll('.shop')];
  cards.forEach(c => c.hidden = !c.dataset.text.includes(q));
  if ($('none')) $('none').hidden = cards.some(c => !c.hidden);
}

const slider = () => app.querySelector('.slides');
const current = s => Math.round(s.scrollLeft / s.clientWidth);
function goSlide(n) {
  const s = slider(); if (!s) return;
  s.scrollTo({ left: n * s.clientWidth, behavior: 'smooth' });
}
// Phones swipe natively; this adds mouse dragging on computers.
function dragScroll(el) {
  let x = null, left = 0, moved = false;
  el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; x = e.clientX; left = el.scrollLeft; moved = false; });
  el.addEventListener('pointermove', e => {
    if (x === null) return;
    if (!e.buttons) { x = null; el.classList.remove('drag'); return; }
    if (Math.abs(e.clientX - x) > 6) { moved = true; el.classList.add('drag'); el.scrollLeft = left - (e.clientX - x); }
  });
  const stop = () => { x = null; el.classList.remove('drag'); };
  el.addEventListener('pointerup', stop); el.addEventListener('pointerleave', stop);
  el.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}
function setupSlides() {
  const s = slider(), dots = [...app.querySelectorAll('.dots button')], total = SLIDES.length;
  [...s.children].forEach((c, i) => c.dataset.n = i);
  // Endless loop: a copy of the last slide goes first, and a copy of the first goes last.
  const before = s.lastElementChild.cloneNode(true), after = s.firstElementChild.cloneNode(true);
  s.prepend(before); s.append(after);
  const jump = i => s.scrollTo({ left: i * s.clientWidth, behavior: 'instant' });
  let shown = 0, settle, touching = false;
  const mark = () => {
    shown = (current(s) - 1 + total) % total;
    dots.forEach((d, i) => d.classList.toggle('on', i === shown));
    [...s.children].forEach(c => c.classList.toggle('on-screen', Number(c.dataset.n) === shown));
  };
  // Once a swipe stops on a copy, switch to the real slide without any visible movement.
  const wrap = () => {
    if (touching || s.classList.contains('drag')) return;
    const i = current(s);
    if (Math.abs(s.scrollLeft - i * s.clientWidth) > 2) return;
    if (i === 0) jump(total); else if (i === total + 1) jump(1);
  };
  const later = () => { clearTimeout(settle); settle = setTimeout(wrap, 120); };
  s.addEventListener('scroll', () => { mark(); later(); }, { passive: true });
  s.addEventListener('touchstart', () => touching = true, { passive: true });
  ['touchend', 'touchcancel'].forEach(t => s.addEventListener(t, () => { touching = false; later(); }, { passive: true }));
  jump(1); mark(); dragScroll(s);
  new ResizeObserver(() => jump(shown + 1)).observe(s);
  // Auto-slide, pausing while the visitor is touching or pointing at it.
  let held = false, resume = 0;
  const hold = () => held = true, free = () => { held = false; resume = Date.now() + 4000; };
  ['pointerenter', 'touchstart'].forEach(t => s.addEventListener(t, hold, { passive: true }));
  ['pointerleave', 'touchend', 'touchcancel'].forEach(t => s.addEventListener(t, free, { passive: true }));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  slideTimer = setInterval(() => {
    if (!s.isConnected) return clearInterval(slideTimer);
    if (!held && Date.now() > resume && !document.hidden) goSlide(current(s) + 1);
  }, 4500);
}

let cart = null;
function checkout() {
  const parcel = service === 'parcel', rider = RIDER.includes(service);
  if (!me) { $('list').innerHTML = `<div class="card"><p>Sign in or create an account to order.</p><button class="btn w" data-do="tab" data-v="account">Sign in</button></div>`; return; }
  $('list').innerHTML = `<div class="card"><h3>${parcel ? 'Send a parcel' : rider ? 'Delivery details' : 'Booking details'}</h3>
    ${parcel ? `<label for="pickup">Pickup address</label><input id="pickup" maxlength="200">` : ''}
    <label for="dropoff">${rider ? 'Delivery address' : 'Your address'} (add a landmark)</label><input id="dropoff" maxlength="200">
    <label for="phone">Phone number</label><input id="phone" type="tel" maxlength="20" value="${esc(me.phone)}">
    ${service === 'powerbank' ? '<label for="mopo">Your MOPO registration ID</label><input id="mopo" maxlength="40"><p class="m">Only MOPO-registered users can hire. The provider checks your ID before handover.</p>' : ''}
    <label for="note">${NEED[service] || 'Describe the job and when you need it'}</label><textarea id="note" maxlength="300" rows="2"></textarea>
    <label for="pay">Payment</label><select id="pay"><option value="cash">${rider ? 'Cash on delivery' : 'Cash to provider'}</option><option value="transfer">Bank transfer</option></select>
    ${fees.bank_details ? `<p class="m">Transfer to: ${esc(fees.bank_details)}</p>` : ''}
    ${rider ? `<p class="m">Delivery fee: <b>${money(fees['fee_' + service])}</b></p>` : '<p class="m">No delivery fee. The provider will contact you to agree the time.</p>'}
    <button class="btn w" data-do="order">${rider ? 'Place order' : 'Send booking'}</button></div>`;
}

function orderCard(o, buttons = '') {
  const lines = o.lines.map(l => `${l.qty} × ${esc(l.name)}`).join(', ');
  return `<div class="card"><div class="row" style="border:0;padding-top:0"><h3>#${o.number} ${NAMES[o.service]}</h3><span class="tag ${o.status}">${label(o)}</span></div>
    ${o.vendor_name ? `<p>${esc(o.vendor_name)}: ${lines}</p>` : ''}${o.note ? `<p>Note: ${esc(o.note)}</p>` : ''}
    <p class="m">${RIDER.includes(o.service) ? `From: ${esc(o.pickup)}<br>To: ${esc(o.dropoff)}` : `At: ${esc(o.dropoff)}`}</p>${o.mopo_id ? `<p class="m">MOPO ID: <b>${esc(o.mopo_id)}</b></p>` : ''}
    <p class="m">Customer: ${esc(o.customer_name)} <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a></p>
    ${o.rider_name ? `<p class="m">Rider: ${esc(o.rider_name)} <a href="tel:${esc(o.rider_phone)}">${esc(o.rider_phone)}</a></p>` : ''}
    <p><b>${money(o.total)}</b> <span class="m">${RIDER.includes(o.service) ? `(delivery ${money(o.delivery_fee)}) ` : ''}· ${o.payment_method === 'cash' ? 'Cash' : 'Transfer'} · ${o.paid ? 'Paid' : 'Not paid'}</span></p>${me && o.rider_id && o.rider_id !== me.id && !['delivered', 'cancelled'].includes(o.status) ? `<button class="btn" data-do="track" data-id="${o.id}">📍 Track rider live</button>` : ''}${buttons}${rateButtons(o)}</div>`;
}
const act = (o, a, label, style = '') => `<button class="btn ${style}" data-do="act" data-v="${a}" data-id="${o.id}">${label}</button>`;
const getOrders = () => db.from('orders').select('*').order('created_at', { ascending: false }).limit(100);

async function orders() {
  await loadMyReviews();
  const list = await run(getOrders().eq('customer_id', me.id));
  if (tab !== 'orders') return;
  app.innerHTML = `<h2>My orders</h2>` + (list.map(o => orderCard(o,
    o.rider_id === null && (o.status === 'new' || (o.service === 'parcel' && o.status === 'ready')) ? act(o, 'cancel', 'Cancel order', 'r') : '')).join('')
    || '<div class="card">You have no orders yet.</div>');
}

/* ---------- Vendor, rider, admin ---------- */
async function work() {
  if (me.role !== 'admin' && !me.approved) {
    app.innerHTML = `<div class="card"><h3>Waiting for approval</h3><p>The admin needs to approve your ${me.role} account. Check back soon.</p></div>`; return;
  }
  await ({ vendor: shop, rider: jobs, admin }[me.role])();
}

function shopButtons(o) {
  if (o.status === 'new') return act(o, 'accept', 'Accept') + act(o, 'cancel', 'Reject', 'r');
  let b = '';
  if (RIDER.includes(o.service)) { if (o.status === 'accepted') b = act(o, 'ready', 'Ready for pickup'); return b; }
  if (HIRE.includes(o.service)) {
    if (o.status === 'accepted') b = act(o, 'handover', 'Handed over');
    if (o.status === 'picked') b = act(o, 'complete', 'Returned to me');
  } else if (o.status === 'accepted') b = act(o, 'complete', 'Job done');
  if (!o.paid && o.payment_method === 'cash' && ['picked', 'delivered'].includes(o.status)) b += act(o, 'paid', 'Cash received', 's');
  return b;
}

async function shop() {
  const v = await run(db.from('vendors').select('*, items(*)').eq('id', me.id).maybeSingle());
  await loadMyReviews();
  const list = v ? await run(getOrders().eq('vendor_id', me.id)) : [];
  if (tab !== 'work') return;
  const form = `<div class="card"><h3>Your details</h3>
    <label for="bname">Business name</label><input id="bname" maxlength="80" value="${esc(v?.business_name)}">
    <label for="bservice">What do you offer?</label><select id="bservice">${Object.keys(SERVICES).filter(k => k !== 'parcel').map(k => `<option value="${k}" ${v?.service === k ? 'selected' : ''}>${k === 'other' ? 'Something else (describe it)' : NAMES[k]}</option>`).join('')}</select>
    <div id="custom" hidden>
      <p class="m">Answer these clearly. The admin reviews your listing before customers see it.</p>
      <label for="ctitle">1. Name your service (3 to 40 letters)</label><input id="ctitle" maxlength="40" placeholder="e.g. Home hair braiding" value="${esc(v?.title)}">
      <label for="cdesc">2. What do you do, where, and when? (at least 30 letters)</label><textarea id="cdesc" rows="3" maxlength="300" placeholder="e.g. I braid hair in your hostel or home around Oko, Monday to Saturday.">${esc(v?.description)}</textarea>
      <label for="cicon">3. Pick a picture</label><select id="cicon">${CUSTOM_ICONS.map(i => `<option ${v?.icon === i ? 'selected' : ''}>${i}</option>`).join('')}</select>
      <p class="m">4. After saving, add each job and its price to your price list.</p>
      <p class="m">How customers will see it:</p><div class="card" id="preview"></div>
    </div>
    <label for="baddr">Address</label><input id="baddr" maxlength="200" value="${esc(v?.address)}">
    <label for="bopen">Status</label><select id="bopen"><option value="1">Open</option><option value="0" ${v && !v.is_open ? 'selected' : ''}>Closed</option></select>
    <button class="btn w" data-do="saveShop">Save</button></div>`;
  if (!v) app.innerHTML = `<h2>Set up your listing</h2>` + form;
  else app.innerHTML = (v.listed ? '' : '<div class="card"><b>Waiting for review.</b><p>Customers cannot see your listing until the admin approves it.</p></div>') +
    `<h2>Orders and bookings</h2>` + (list.map(o => orderCard(o, shopButtons(o))).join('') || '<div class="card">Nothing yet.</div>') +
    `<h2>Price list</h2><div class="card">` + v.items.sort((a, b) => a.name.localeCompare(b.name)).map(i => `<div class="row"><span>${esc(i.name)} · <b>${money(i.price)}</b></span><span style="white-space:nowrap">
      <button class="btn s" data-do="toggle" data-id="${i.id}" data-v="${!i.available}">${i.available ? 'Available' : 'Not available'}</button>
      <button class="btn r" data-do="remove" data-id="${i.id}" aria-label="Remove ${esc(i.name)}">✕</button></span></div>`).join('') +
    `<label for="iname">New item or job</label><input id="iname" maxlength="80" placeholder="${HINTS[v.service]}">
    <label for="iprice">Price (₦)</label><input id="iprice" type="number" inputmode="numeric" min="1">
    <button class="btn w" data-do="addItem">Add to price list</button></div>` + form;
  const preview = () => {
    $('custom').hidden = $('bservice').value !== 'other';
    $('preview').innerHTML = `<h3>${esc($('cicon').value)} ${esc(val('bname') || 'Your business')}</h3><p><b>${esc(val('ctitle') || 'Service name')}</b></p><p>${esc(val('cdesc') || 'Your description')}</p>`;
  };
  ['bname', 'bservice', 'ctitle', 'cdesc', 'cicon'].forEach(id => $(id).addEventListener('input', preview));
  preview();
}

async function jobs() {
  await loadMyReviews();
  const all = await run(getOrders());
  if (tab !== 'work') return;
  const mine = all.filter(o => o.rider_id === me.id), open = all.filter(o => !o.rider_id && RIDER.includes(o.service) && ['accepted', 'ready'].includes(o.status) && o.customer_id !== me.id);
  app.innerHTML = liveCard() + `<h2>Available jobs</h2>` + (open.map(o => orderCard(o, liveOk ? act(o, 'claim', 'Take this job') : '<p class="m">Turn on live location to take this job.</p>')).join('') || '<div class="card">No jobs right now.</div>') +
    `<h2>My jobs</h2>` + (mine.map(o => {
      let b = '';
      if (o.status === 'accepted') b = '<p class="m">Waiting for the vendor to finish.</p>';
      if (o.status === 'ready') b = act(o, 'picked', 'I have picked it up');
      if (['accepted', 'ready'].includes(o.status)) b += act(o, 'release', 'Drop job', 's');
      if (o.status === 'picked') b = act(o, 'delivered', 'Delivered');
      if (!o.paid && o.payment_method === 'cash' && ['picked', 'delivered'].includes(o.status)) b += act(o, 'paid', 'Cash received', 's');
      return orderCard(o, b);
    }).join('') || '<div class="card">You have not taken a job yet.</div>');
}

let adminView = 'home', orderFilter = 'open', adminData = { list: [], people: [], vendors: [] };
const isOpen = o => !['delivered', 'cancelled'].includes(o.status);
const FILTERS = { open: ['Open', isOpen], unpaid: ['Unpaid', o => !o.paid && o.status !== 'cancelled'], delivered: ['Completed', o => o.status === 'delivered'], cancelled: ['Cancelled', o => o.status === 'cancelled'], all: ['All', () => true] };
const finder = text => `<input id="find" type="search" placeholder="${text}" aria-label="${text}">`;
const stat = (n, text, view, filter = '') => `<button class="stat" data-do="adminGo" data-v="${view}" data-id="${filter}"><b>${n}</b>${text}</button>`;

async function admin() {
  const [people, list, vendors] = await Promise.all([
    run(db.from('profiles').select('*').order('created_at', { ascending: false }).limit(500)),
    run(db.from('orders').select('*').order('created_at', { ascending: false }).limit(500)),
    run(db.from('vendors').select('*, items(*)'))
  ]);
  if (tab !== 'work') return;
  adminData = { people, list, vendors };
  drawAdmin();
}

function drawAdmin() {
  const { people, list, vendors } = adminData;
  const waiting = people.filter(p => ['vendor', 'rider'].includes(p.role) && !p.approved);
  const review = vendors.filter(v => v.service === 'other' && !v.listed);
  const pending = waiting.length + review.length;
  const menu = { home: 'Overview', approve: `Approvals${pending ? ` (${pending})` : ''}`, orders: 'Orders', people: 'People', settings: 'Settings' };
  let body = '';

  const personRow = p => {
    const v = vendors.find(x => x.id === p.id);
    return `<div class="row find" data-text="${esc([p.full_name, p.phone, p.role, v?.business_name].join(' ').toLowerCase())}"><span><b>${esc(p.full_name || 'No name')}</b> · ${p.role}
      ${v ? `<br>${vIcon(v)} ${esc(v.business_name)} · ${vKind(v)}` : ''}<br><a href="tel:${esc(p.phone)}">${esc(p.phone)}</a></span>
      ${['vendor', 'rider'].includes(p.role) ? `<button class="btn ${p.approved ? 'r' : ''}" data-do="approve" data-id="${p.id}" data-v="${!p.approved}">${p.approved ? 'Unapprove' : 'Approve'}</button>` : ''}${accountControls(p)}</div>`;
  };
  const listingCard = v => `<div class="card"><h3>${vIcon(v)} ${esc(v.business_name)}</h3><p><b>${esc(v.title)}</b></p><p>${esc(v.description)}</p>
    <p class="m">${v.items.map(i => `${esc(i.name)} ${money(i.price)}`).join(', ') || 'No prices added yet'}</p>
    <button class="btn ${v.listed ? 'r' : ''}" data-do="listing" data-id="${v.id}" data-v="${!v.listed}">${v.listed ? 'Hide' : 'Approve listing'}</button></div>`;

  if (adminView === 'home') {
    const today = list.filter(o => new Date(o.created_at).toDateString() === new Date().toDateString());
    const sum = (rows, k) => rows.reduce((t, o) => t + o[k], 0);
    const done = list.filter(o => o.status === 'delivered');
    body = `<div class="stats">${stat(today.length, 'Orders today', 'orders', 'all')}${stat(list.filter(isOpen).length, 'Open orders', 'orders', 'open')}
      ${stat(pending, 'Need approval', 'approve')}${stat(list.filter(FILTERS.unpaid[1]).length, 'Unpaid', 'orders', 'unpaid')}
      ${stat(money(sum(done, 'total')), 'Completed value', 'orders', 'delivered')}${stat(money(sum(done, 'delivery_fee')), 'Delivery fees', 'orders', 'delivered')}
      ${stat(people.filter(p => p.role === 'customer').length, 'Customers', 'people')}${stat(vendors.length, 'Businesses', 'people')}
      ${stat(people.filter(p => p.role === 'rider' && p.approved).length, 'Active riders', 'people')}</div>`;
  } else if (adminView === 'approve') {
    body = (waiting.length ? `<h2>Vendors and riders</h2><div class="card">${waiting.map(personRow).join('')}</div>` : '') +
      (review.length ? `<h2>Custom services</h2>` + review.map(listingCard).join('') : '') ||
      '<div class="card">Nothing is waiting for you.</div>';
  } else if (adminView === 'orders') {
    const riders = people.filter(p => p.role === 'rider' && p.approved);
    const rows = list.filter(FILTERS[orderFilter][1]);
    body = `<div class="pills">${Object.entries(FILTERS).map(([k, f]) => `<button class="chip ${k === orderFilter ? 'on' : ''}" data-do="adminGo" data-v="orders" data-id="${k}">${f[0]}</button>`).join('')}</div>
      ${finder('Search name, phone or order number')}<button class="btn s w" data-do="csv">Download these orders (spreadsheet)</button>` +
      (rows.map(o => {
        let b = (!o.paid && o.status !== 'cancelled' ? act(o, 'paid', 'Mark paid', 's') : '') +
          (o.rider_id && ['accepted', 'ready'].includes(o.status) ? act(o, 'release', 'Remove rider', 's') : '') +
          (isOpen(o) ? act(o, 'cancel', 'Cancel', 'r') : '');
        if (!o.rider_id && RIDER.includes(o.service) && ['accepted', 'ready'].includes(o.status) && riders.length)
          b += `<label for="r-${o.id}">Send a rider</label><select id="r-${o.id}">${riders.map(r => `<option value="${r.id}">${esc(r.full_name)} · ${esc(r.phone)}</option>`).join('')}</select><button class="btn" data-do="assign" data-id="${o.id}">Assign rider</button>`;
        const text = esc(['#' + o.number, o.customer_name, o.phone, o.vendor_name, o.rider_name, NAMES[o.service]].join(' ').toLowerCase());
        return `<div class="find" data-text="${text}"><p class="m">${new Date(o.created_at).toLocaleString('en-NG')}</p>${orderCard(o, b)}</div>`;
      }).join('') || '<div class="card">No orders here.</div>');
  } else if (adminView === 'people') {
    body = finder('Search name, phone or business') + `<div class="card">${people.map(personRow).join('')}</div>` +
      vendors.filter(v => v.service === 'other' && v.listed).map(listingCard).join('');
  } else {
    body = `<div class="card">` + FEES.map(k => `<label for="fee_${k}">${NAMES[k]} delivery fee (₦)</label><input id="fee_${k}" type="number" min="0" value="${fees['fee_' + k]}">`).join('') +
      `<label for="bank">Bank details for transfers</label><input id="bank" maxlength="300" value="${esc(fees.bank_details)}" placeholder="Bank, account number, name">
      <button class="btn w" data-do="saveFees">Save</button></div>`;
  }
  app.innerHTML = `<div class="pills">${Object.entries(menu).map(([k, t]) => `<button class="chip ${k === adminView ? 'on' : ''}" data-do="adminGo" data-v="${k}">${t}</button>`).join('')}</div>${body}`;
  $('find')?.addEventListener('input', () => {
    const q = val('find').toLowerCase();
    app.querySelectorAll('.find').forEach(el => el.style.display = el.dataset.text.includes(q) ? '' : 'none');
  });
}

function downloadOrders() {
  // A leading quote stops spreadsheet apps running customer text as a formula.
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [['Order', 'Date', 'Service', 'Status', 'Customer', 'Phone', 'Provider', 'Rider', 'Address', 'Total', 'Delivery fee', 'Payment', 'Paid']]
    .concat(adminData.list.filter(FILTERS[orderFilter][1]).map(o => [o.number, new Date(o.created_at).toLocaleString('en-NG'), NAMES[o.service], label(o), o.customer_name, o.phone, o.vendor_name, o.rider_name, o.dropoff, o.total, o.delivery_fee, o.payment_method, o.paid ? 'Yes' : 'No']));
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'okoconnect-orders.csv' });
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Ratings ---------- */
let ratings = {}, myReviews = new Set();
// Everyone starts in good standing: three starting 4-star votes, which real reviews then outweigh.
function standing(count = 0, total = 0) {
  const score = (Number(total) + 12) / (Number(count) + 3);
  const [name, style] = score >= 4.5 ? ['Excellent', 'top'] : score >= 3.5 ? ['Good standing', 'good'] : score >= 2.5 ? ['Fair', 'fair'] : ['Low rating', 'low'];
  return { name, style, note: Number(count) ? `${(total / count).toFixed(1)}★ from ${count} review${count > 1 ? 's' : ''}` : 'No reviews yet' };
}
const badge = (count, total) => { const s = standing(count, total); return `<span class="tag ${s.style}">${s.name}</span>`; };
const loadMyReviews = async () => {
  const rows = await run(db.from('reviews').select('order_id, subject_id').eq('reviewer_id', me.id));
  myReviews = new Set((Array.isArray(rows) ? rows : []).map(r => r.order_id + ':' + r.subject_id));
};
function rateButtons(o) {
  if (!me || o.status !== 'delivered') return '';
  const parties = [[o.customer_id, o.customer_name], [o.vendor_id, o.vendor_name], [o.rider_id, o.rider_name]];
  if (!parties.some(p => p[0] === me.id)) return '';
  return parties.filter(([id]) => id && id !== me.id && !myReviews.has(o.id + ':' + id)).map(([id, name]) => `<details class="rate"><summary>⭐ Rate ${esc(name)}</summary>
    <label for="st-${o.id}-${id}">Stars</label><select id="st-${o.id}-${id}"><option value="">Choose</option><option value="5">★★★★★ Excellent</option><option value="4">★★★★ Good</option><option value="3">★★★ Fair</option><option value="2">★★ Poor</option><option value="1">★ Very poor</option></select>
    <label for="cm-${o.id}-${id}">Comment (optional)</label><input id="cm-${o.id}-${id}" maxlength="200">
    <button class="btn" data-do="review" data-id="${o.id}" data-v="${id}">Send review</button></details>`).join('');
}

/* ---------- Community: chat and members ---------- */
let communityView = 'chat', members = [], memberFilter = 'all';
const chatBox = () => `<div class="card chat"><h3>💬 OkoConnect chat <span class="live">● live</span></h3><div id="chat" aria-live="polite"><p class="m">Loading…</p></div>
  <div class="say"><input id="chatText" maxlength="300" placeholder="Write a comment…" aria-label="Write a comment"><button class="btn" data-do="send">Send</button></div>
  <p class="m">Everyone signed in can see this. Don't post private details.</p></div>`;
const bubble = m => `<div class="msg ${m.user_id === me.id ? 'mine' : ''}" data-msg="${m.id}">
  <button class="who" data-do="member" data-v="${m.user_id}">${avatar(m.name, m.user_id === me.id ? me.avatar : members.find(x => x.id === m.user_id)?.avatar)}${esc(m.name)}</button><span>${esc(m.body)}</span>
  <small>${new Date(m.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}${me.role === 'admin' ? ` <button data-do="delMsg" data-id="${m.id}" aria-label="Delete message">✕</button>` : ''}</small></div>`;
const toLatest = () => { const c = $('chat'); if (c) c.scrollTop = c.scrollHeight; };
async function loadChat() {
  const rows = await run(db.from('messages').select('*').order('id', { ascending: false }).limit(60));
  if (!members.length) { const list = await run(db.rpc('member_list')); members = Array.isArray(list) ? list : []; }
  const box = $('chat'); if (!box) return;
  box.innerHTML = (Array.isArray(rows) ? rows.reverse() : []).map(bubble).join('') || '<p class="m empty">No comments yet. Say hello!</p>';
  toLatest();
  $('chatText').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) actions.send(); };
}
function newMessage({ new: m }) {
  const box = $('chat');
  if (!box || box.querySelector(`[data-msg="${m.id}"]`)) return;
  box.querySelector('.empty')?.remove();
  box.insertAdjacentHTML('beforeend', bubble(m));
  toLatest();
}

const ROLE_NAMES = { customer: 'Customer', vendor: 'Vendor', rider: 'Rider' };
const avatar = (name, path) => path ? `<img class="av" src="${esc(photoUrl(path))}" alt="" loading="lazy">` : `<span class="av">${esc((name || '?').trim().charAt(0).toUpperCase())}</span>`;
const memberRow = m => `<button class="member" data-do="member" data-v="${m.id}" data-role="${m.role}" data-text="${esc([m.full_name, m.business_name, m.title, NAMES[m.service], m.role].join(' ').toLowerCase())}">
  ${avatar(m.full_name, m.avatar)}<span class="info"><b>${esc(m.full_name)}</b><br><small>${ROLE_NAMES[m.role]}${m.business_name ? ' · ' + esc(m.business_name) : ''}</small></span>${badge(m.reviews, m.stars)}</button>`;

async function community() {
  const pills = `<div class="pills">${[['chat', 'Chat'], ['members', 'Members']].map(([k, t]) => `<button class="chip ${k === communityView ? 'on' : ''}" data-do="communityGo" data-v="${k}">${t}</button>`).join('')}</div>`;
  if (communityView === 'chat') { app.innerHTML = pills + chatBox(); return loadChat(); }
  const rows = await run(db.rpc('member_list'));
  if (tab !== 'community') return;
  members = Array.isArray(rows) ? rows : [];
  app.innerHTML = pills + `<input id="find" type="search" placeholder="Search members" aria-label="Search members">
    <div class="pills" style="padding-top:10px">${[['all', 'All'], ['vendor', 'Vendors'], ['rider', 'Riders'], ['customer', 'Customers']].map(([k, t]) => `<button class="chip ${k === memberFilter ? 'on' : ''}" data-do="memberFilter" data-v="${k}">${t}</button>`).join('')}</div>
    <div id="people">${members.map(memberRow).join('') || '<div class="card">No members yet.</div>'}</div>`;
  $('find').addEventListener('input', filterMembers);
  filterMembers();
}
function filterMembers() {
  const q = val('find').toLowerCase();
  app.querySelectorAll('.member').forEach(el => el.hidden = !(el.dataset.text.includes(q) && (memberFilter === 'all' || el.dataset.role === memberFilter)));
}
async function showMember(id) {
  if (!me) return say('Sign in to see profiles');
  if (!members.some(m => m.id === id)) { const rows = await run(db.rpc('member_list')); members = Array.isArray(rows) ? rows : []; }
  const m = members.find(x => x.id === id);
  if (!m) return say('This profile is not available');
  const rows = await run(db.rpc('member_reviews', { p_subject: id }));
  const s = standing(m.reviews, m.stars);
  tab = 'community'; communityView = 'profile'; drawNav();
  app.innerHTML = `<button class="btn s" data-do="communityGo" data-v="members">‹ Members</button>
    <div class="card profile">${avatar(m.full_name, m.avatar)}<h2>${esc(m.full_name)}</h2>${m.bio ? `<p class="bio">${esc(m.bio)}</p>` : ''}<p>${ROLE_NAMES[m.role]}${m.business_name ? ' · ' + esc(m.business_name) : ''}${m.service ? ' · ' + esc(m.service === 'other' ? m.title : NAMES[m.service]) : ''}</p>
      <p>${badge(m.reviews, m.stars)}</p><p class="m">${s.note} · Joined ${new Date(m.joined).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' })}</p></div>
    <h2>Reviews</h2>` + ((Array.isArray(rows) ? rows : []).map(r => `<div class="card"><p><b>${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</b></p>${r.comment ? `<p>${esc(r.comment)}</p>` : ''}
      <p class="m">${esc(r.reviewer)} · ${ROLE_NAMES[r.reviewer_role] || 'Admin'}${r.hidden ? ' · Hidden' : ''}</p>${me.role === 'admin' ? `<button class="btn s" data-do="hideReview" data-id="${r.id}" data-v="${!r.hidden}">${r.hidden ? 'Show' : 'Hide'}</button>` : ''}</div>`).join('') || '<div class="card">No reviews yet.</div>');
  app.dataset.member = id;
  scrollTo(0, 0);
}

/* ---------- Announcements and notifications ---------- */
let notices = [], readIds = new Set();
async function loadNotices() {
  const [rows, reads] = await Promise.all([
    run(db.from('announcements').select('*').order('id', { ascending: false }).limit(50)),
    run(db.from('announcement_reads').select('announcement_id'))
  ]);
  notices = Array.isArray(rows) ? rows : [];
  readIds = new Set((Array.isArray(reads) ? reads : []).map(r => r.announcement_id));
  countUnread();
}
function countUnread() {
  const n = notices.filter(x => !readIds.has(x.id)).length, dot = $('unread');
  if (!dot) return;
  dot.textContent = n > 9 ? '9+' : n; dot.hidden = !n;
  $('bell').setAttribute('aria-label', n ? `Announcements, ${n} unread` : 'Announcements');
}
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function news() {
  await loadNotices();
  if (tab !== 'news') return;
  const sub = canPush() ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null;
  const on = sub && Notification.permission === 'granted';
  app.innerHTML = `<h2>📢 Announcements</h2>` +
    (on ? '' : `<div class="card">${canPush() ? '<p>Get announcements on your phone, even when the app is closed.</p><button class="btn w" data-do="pushOn">Turn on notifications</button>'
      : '<p class="m">To get phone notifications, install the app first, then open it from your home screen.</p>'}</div>`) +
    (me.role === 'admin' ? `<div class="card"><h3>Send to everyone</h3><label for="atitle">Title</label><input id="atitle" maxlength="80">
      <label for="abody">Message</label><textarea id="abody" rows="3" maxlength="500"></textarea><button class="btn w" data-do="announce">Send announcement</button></div>` : '') +
    (notices.map(x => `<details class="card news ${readIds.has(x.id) ? '' : 'new'}" data-id="${x.id}"><summary><span class="dot"></span><b>${esc(x.title)}</b><small>${new Date(x.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })} · <span class="state">${readIds.has(x.id) ? 'Read' : 'Unread'}</span></small></summary>
      <p>${esc(x.body)}</p>${me.role === 'admin' ? `<button class="btn r" data-do="delNotice" data-id="${x.id}">Delete</button>` : ''}</details>`).join('') || '<div class="card">No announcements yet.</div>');
  // Opening an announcement marks it as read.
  app.querySelectorAll('details.news').forEach(d => d.addEventListener('toggle', async () => {
    const id = Number(d.dataset.id);
    if (!d.open || readIds.has(id)) return;
    const { error } = await db.from('announcement_reads').insert({ announcement_id: id });
    if (error && error.code !== '23505') return say(error.message);
    readIds.add(id); d.classList.remove('new'); d.querySelector('.state').textContent = 'Read'; countUnread();
  }));
}
const keyBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function savePush(sub) {
  const j = sub.toJSON();
  await run(db.rpc('save_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }));
}
async function callAnnounce(payload) {
  const { data, error } = await db.functions.invoke('announce', { body: payload });
  if (error) {
    const why = await error.context?.json?.().catch(() => null);
    say(why?.error || 'Could not reach the server'); throw error;
  }
  return data;
}

/* ---------- Rider live location ---------- */
let watchId = null, lastSent = 0, liveOk = false, wakeLock = null;
const keepAwake = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* not supported */ } };
function startSharing() {
  if (watchId !== null) return;
  if (!navigator.geolocation) return say('This phone cannot share location');
  keepAwake();
  let last = null;
  const send = async () => {
    if (!last) return;
    lastSent = Date.now();
    const { error } = await db.rpc('share_location', { p_lat: last.latitude, p_lng: last.longitude, p_accuracy: last.accuracy });
    if (error) return say(error.message);
    if (!liveOk) { liveOk = true; if (tab === 'work') show(); }
  };
  watchId = navigator.geolocation.watchPosition(p => { last = p.coords; if (Date.now() - lastSent > 8000) send(); },
    e => { if (e.code === 1) { stopSharing(); say('Location is blocked. Allow it in your browser settings.'); } else say('Looking for your location…'); },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  // A rider standing still gets no new positions, so repeat the last one.
  startSharing.beat = setInterval(() => { if (Date.now() - lastSent > 45000) send(); }, 15000);
}
function stopSharing(forget) {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  clearInterval(startSharing.beat); wakeLock?.release?.(); watchId = null; lastSent = 0; liveOk = false;
  if (forget) { try { localStorage.removeItem('okoLive'); } catch (e) {} db.rpc('stop_location').then(() => {}); }
  if (tab === 'work') show();
}
const wasSharing = () => { try { return localStorage.getItem('okoLive') === me.id; } catch (e) { return false; } };
document.addEventListener('visibilitychange', () => { if (!document.hidden && watchId !== null) keepAwake(); });

const liveCard = () => watchId !== null
  ? `<div class="card livecard"><h3><span class="live">●</span> ${liveOk ? 'Live location is ON' : 'Finding your location…'}</h3><p class="m">Keep OkoConnect open on your screen while you ride. Tracking pauses if you switch apps or lock the phone.</p><button class="btn s" data-do="liveOff">Go offline</button></div>`
  : `<div class="card"><h3>📍 Turn on live location to take jobs</h3><p class="m">While you are on a job, the customer, the vendor and the admin can see where you are on a map. It is removed when the job ends.</p>
     <label class="check"><input type="checkbox" id="consent"> I agree that OkoConnect may collect and show my live location.</label><button class="btn w" data-do="liveOn">Turn on live location</button></div>`;

/* ---------- Tracking map ---------- */
let trackId = null, trackMap = null, trackPin = null, trackTimer = null, trackChannel = null;
function loadMapTools() {
  if (window.L) return Promise.resolve();
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
  if (!$('leafletcss')) document.head.insertAdjacentHTML('beforeend', `<link id="leafletcss" rel="stylesheet" href="${base}leaflet.min.css">`);
  return new Promise((ok, fail) => {
    const s = Object.assign(document.createElement('script'), { src: base + 'leaflet.min.js', onload: ok, onerror: () => { s.remove(); fail(new Error('Map did not load')); } });
    document.head.append(s);
  });
}
function stopTracking() {
  clearInterval(trackTimer); trackTimer = null;
  if (trackChannel) db.removeChannel(trackChannel);
  trackChannel = null; trackMap?.remove(); trackMap = trackPin = null;
}
async function track() {
  stopTracking();
  app.innerHTML = `<button class="btn s" data-do="tab" data-v="${me.role === 'customer' ? 'orders' : 'work'}">‹ Back</button>
    <div class="card" id="trackInfo" style="margin-top:12px"><p class="m">Loading…</p></div><div id="map"></div><p class="m" id="trackAge"></p>`;
  trackChannel = db.channel('track-' + trackId).on('postgres_changes', { event: '*', schema: 'public', table: 'order_locations', filter: 'order_id=eq.' + trackId }, refreshTrack).subscribe();
  trackTimer = setInterval(refreshTrack, 10000);
  try { await loadMapTools(); } catch (e) { say('The map could not load. Check your internet.'); }
  await refreshTrack();
}
async function refreshTrack() {
  if (tab !== 'track' || !$('map')) return stopTracking();
  const o = await run(db.from('orders').select('*').eq('id', trackId).single());
  const loc = await run(db.from('order_locations').select('*').eq('order_id', trackId).maybeSingle());
  if (tab !== 'track' || !$('map')) return;
  const steps = ['Rider assigned', 'Ready for pickup', 'On the way', 'Delivered'];
  const step = o.status === 'delivered' ? 3 : o.status === 'picked' ? 2 : o.status === 'ready' ? 1 : 0;
  $('trackInfo').innerHTML = `<h3>#${o.number} ${NAMES[o.service]} · ${label(o)}</h3>
    ${o.rider_name ? `<p>Rider: <b>${esc(o.rider_name)}</b> <a href="tel:${esc(o.rider_phone)}">${esc(o.rider_phone)}</a></p>` : '<p>No rider yet.</p>'}
    <p class="m">From: ${esc(o.pickup)}<br>To: ${esc(o.dropoff)}</p><ol class="steps-line">${steps.map((s, i) => `<li class="${i <= step ? 'done' : ''}">${s}</li>`).join('')}</ol>`;
  if (!loc) { $('trackAge').textContent = o.status === 'delivered' ? 'This trip has ended.' : 'Waiting for the rider’s location…'; return; }
  const mins = Math.floor((Date.now() - new Date(loc.updated_at)) / 60000);
  $('trackAge').textContent = mins < 1 ? 'Live: updated just now' : `Last seen ${mins} min ago. The rider may have poor network or a locked phone.`;
  if (!window.L) return;
  const at = [loc.lat, loc.lng];
  if (!trackMap) {
    trackMap = L.map('map').setView(at, 16);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(trackMap);
    trackPin = L.marker(at, { icon: L.divIcon({ className: 'bike', html: '🏍️', iconSize: [40, 40], iconAnchor: [20, 20] }) }).addTo(trackMap);
  } else { trackPin.setLatLng(at); if (!trackMap.getBounds().pad(-0.15).contains(at)) trackMap.panTo(at); }
}

/* ---------- Restricted accounts ---------- */
const BLOCKED = {
  frozen: ['🧊', 'Your account is frozen', 'It is on hold for now. You cannot order, sell, ride or chat until the admin unfreezes it.'],
  suspended: ['⛔', 'Your account is suspended', 'You cannot use OkoConnect with this account while it is suspended.'],
  removed: ['🚫', 'Your account has been removed', 'This account has been closed by the admin and can no longer be used.']
};
function showBlocked() {
  const [icon, title, text] = BLOCKED[me.status];
  nav.innerHTML = ''; $('bell').hidden = true; $('who').textContent = '';
  app.innerHTML = `<div class="card profile"><p style="font-size:56px">${icon}</p><h2>${title}</h2><p>${text}</p>
    ${me.status_reason ? `<p><b>Reason:</b> ${esc(me.status_reason)}</p>` : ''}<p class="m">If you think this is a mistake, contact the OkoConnect admin.</p>
    <button class="btn w" data-do="signout">Sign out</button></div>`;
}
// Notice a freeze or restore while the app is already open.
async function checkStatus() {
  if (!me || document.hidden) return;
  const { data } = await db.from('profiles').select('status').eq('id', me.id).maybeSingle();
  if (data?.status && data.status !== me.status) location.reload();
}
function accountControls(p) {
  if (p.role === 'admin') return '';
  const status = p.status || 'active';
  const button = (to, text, style) => status === to ? '' : `<button class="btn ${style}" data-do="account" data-id="${p.id}" data-v="${to}">${text}</button>`;
  return `<details class="rate manage"><summary>Manage account${status === 'active' ? '' : ` <span class="tag cancelled">${status}</span>`}</summary>
    <label for="why-${p.id}">Reason (the user will see this)</label><input id="why-${p.id}" maxlength="300" value="${esc(p.status_reason)}">
    ${button('active', 'Restore', '')}${button('frozen', 'Freeze', 's')}${button('suspended', 'Suspend', 'r')}${button('removed', 'Remove', 'r')}</details>`;
}

/* ---------- Profile ---------- */
const photoUrl = path => db.storage.from('avatars').getPublicUrl(path).data.publicUrl;
async function saveProfile(changes) {
  const next = { full_name: me.full_name, phone: me.phone, bio: me.bio || '', avatar: me.avatar || '', ...changes };
  await run(db.rpc('update_profile', { p_name: next.full_name, p_phone: next.phone, p_bio: next.bio, p_avatar: next.avatar }));
  Object.assign(me, next); members = [];
  $('who').textContent = me.full_name;
}
// Crop to a small square before uploading. This saves data and drops hidden details such as where the photo was taken.
async function squarePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight), canvas = document.createElement('canvas');
    canvas.width = canvas.height = 400;
    canvas.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 400, 400);
    return await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.82));
  } finally { URL.revokeObjectURL(url); }
}
// Keeps any unsaved typing while the picture changes.
function showFace() { if ($('face')) $('face').innerHTML = avatar(me.full_name, me.avatar); }
async function uploadPhoto(file) {
  if (!file) return;
  say('Uploading photo…');
  let blob;
  try { blob = await squarePhoto(file); } catch (e) { return say('That file is not a picture this phone can read'); }
  const path = `${me.id}/${Date.now()}.jpg`, old = me.avatar;
  await run(db.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg' }));
  await saveProfile({ avatar: path });
  if (old) await db.storage.from('avatars').remove([old]);
  showFace(); say('Photo updated');
}

/* ---------- Forgot password ---------- */
async function reset() {
  app.innerHTML = `<div class="card"><h2>Choose a new password</h2>
    <label for="rpass">New password (8 or more characters)</label><div class="pw"><input id="rpass" type="password" autocomplete="new-password"><button type="button" data-do="peek" data-v="rpass" aria-label="Show password">👁️ Show</button></div>
    <button class="btn w" data-do="setPassword">Save new password</button></div>`;
}

/* ---------- Install button ---------- */
let installPrompt = null;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const onApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
addEventListener('appinstalled', () => { $('install').hidden = true; });
$('install').hidden = installed();

/* ---------- Account ---------- */
async function account() {
  if (me) {
    app.innerHTML = `<div class="card profile"><div id="face">${avatar(me.full_name, me.avatar)}</div>
        <label class="btn s" for="photo">📷 Change photo</label><input id="photo" type="file" accept="image/*" hidden>
        ${me.avatar ? '<button class="btn r" data-do="removePhoto">Remove photo</button>' : ''}
        <div id="myRating"></div><p class="m">Account type: ${me.role}</p>
        ${me.role === 'admin' ? '' : `<button class="link" data-do="member" data-v="${me.id}">See how others see you</button>`}</div>
      <div class="card"><h3>Public profile</h3><p class="m">Other members can see your name, photo, bio and reviews.</p>
        <label for="pname">Name</label><input id="pname" maxlength="80" value="${esc(me.full_name)}">
        <label for="pbio">Bio</label><textarea id="pbio" rows="3" maxlength="200" placeholder="A few words about you or your business. Don't add phone numbers or addresses.">${esc(me.bio)}</textarea>
        <h3 style="margin-top:14px">Private</h3><p class="m">Your phone and email are not on your public profile. Your phone is shared with the people handling your orders.</p>
        <label for="pphone">Phone number</label><input id="pphone" type="tel" maxlength="20" value="${esc(me.phone)}">
        <label for="pmail">Email</label><input id="pmail" value="${esc(user.email)}" disabled>
        <button class="btn w" data-do="saveProfile">Save changes</button></div>
      <details class="card"><summary><b>Change password</b></summary>
        <label for="oldpass">Current password</label><div class="pw"><input id="oldpass" type="password" autocomplete="current-password"><button type="button" data-do="peek" data-v="oldpass" aria-label="Show password">👁️ Show</button></div>
        <label for="newpass">New password (8 or more characters)</label><div class="pw"><input id="newpass" type="password" autocomplete="new-password"><button type="button" data-do="peek" data-v="newpass" aria-label="Show password">👁️ Show</button></div>
        <button class="btn w" data-do="savePassword">Update password</button></details>
      <button class="btn s w" data-do="signout">Sign out</button>`;
    $('photo').addEventListener('change', e => uploadPhoto(e.target.files[0]).catch(err => console.error(err)));
    if (me.role !== 'admin') {
      const rows = await run(db.rpc('member_reviews', { p_subject: me.id }));
      const shown = (Array.isArray(rows) ? rows : []).filter(r => !r.hidden), total = shown.reduce((t, r) => t + r.stars, 0);
      if ($('myRating')) $('myRating').innerHTML = `<p>${badge(shown.length, total)} <span class="m">${standing(shown.length, total).note}</span></p>`;
    }
    return;
  }
  app.innerHTML = `<div class="card"><h2>${signup ? 'Create account' : 'Sign in'}</h2>
    ${signup ? `<label for="name">Full name</label><input id="name" maxlength="80" autocomplete="name">
      <label for="tel">Phone number</label><input id="tel" type="tel" maxlength="20" autocomplete="tel">
      <label for="role">I want to</label><select id="role"><option value="customer">Order things</option><option value="vendor" ${joinAs === 'vendor' ? 'selected' : ''}>Sell goods or offer a service</option><option value="rider" ${joinAs === 'rider' ? 'selected' : ''}>Deliver as a rider</option></select>` : ''}
    <label for="email">Email</label><input id="email" type="email" autocomplete="email">
    <label for="pass">Password</label><div class="pw"><input id="pass" type="password" minlength="8" autocomplete="${signup ? 'new-password' : 'current-password'}"><button type="button" data-do="peek" data-v="pass" aria-label="Show password">👁️ Show</button></div>
    <button class="btn w" data-do="auth">${signup ? 'Create account' : 'Sign in'}</button>
    ${signup ? '' : '<p style="text-align:center;margin-top:12px"><button class="link" data-do="forgot">Forgot password?</button></p>'}
    <button class="btn s w" data-do="swap">${signup ? 'I already have an account' : 'Create a new account'}</button></div>`;
}

/* ---------- Buttons ---------- */
const actions = {
  tab: v => { tab = v; if (v === 'community' && communityView === 'profile') communityView = 'members'; show(); },
  communityGo: v => { communityView = v; show(); },
  memberFilter: v => { memberFilter = v; app.querySelectorAll('[data-do=memberFilter]').forEach(b => b.classList.toggle('on', b.dataset.v === v)); filterMembers(); },
  member: id => showMember(id),
  send: async () => {
    const box = $('chatText'), text = box.value.trim();
    if (!text) return;
    await run(db.rpc('send_message', { p_body: text }));
    box.value = ''; await loadChat(); $('chatText')?.focus();
  },
  delMsg: async (v, id) => { if (confirm('Delete this comment for everyone?')) { await run(db.from('messages').delete().eq('id', id)); await loadChat(); } },
  review: async (subject, order) => {
    const stars = Number($(`st-${order}-${subject}`).value);
    if (!stars) return say('Choose the stars');
    await run(db.rpc('leave_review', { p_order: order, p_subject: subject, p_stars: stars, p_comment: val(`cm-${order}-${subject}`) }));
    say('Thanks for your review'); show();
  },
  hideReview: async (v, id) => { await run(db.rpc('hide_review', { p_review: id, p_hidden: v === 'true' })); members = []; await showMember(app.dataset.member); },
  service: async v => { service = v; cart = null; await home(); $('list')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  shop: async (v, id) => { service = id; cart = null; await home(); $('v-' + v)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  join: v => { signup = true; joinAs = v; tab = 'account'; show(); scrollTo(0, 0); },
  slide: v => goSlide(current(slider()) + Number(v)),
  dot: v => goSlide(Number(v) + 1),
  search: () => { filterShops(); $('shops')?.scrollIntoView({ behavior: 'smooth' }); },
  swap: () => { signup = !signup; show(); },
  choose: v => {
    const items = [...document.querySelectorAll(`[data-vendor="${v}"]`)].map(i => ({ id: i.dataset.item, qty: parseInt(i.value, 10) || 0 })).filter(i => i.qty > 0);
    if (!items.length) return say('Enter a quantity for at least one item');
    cart = { vendor: v, items }; checkout(); $('list').scrollIntoView();
  },
  order: async () => {
    const n = await run(db.rpc('place_order', { p_service: service, p_vendor: cart?.vendor || null, p_items: cart?.items || [],
      p_pickup: service === 'parcel' ? val('pickup') : '', p_dropoff: val('dropoff'), p_phone: val('phone'), p_note: val('note'), p_payment: val('pay'), p_mopo: service === 'powerbank' ? val('mopo') : '' }));
    service = ''; cart = null; tab = 'orders'; show(); say(`Order #${n} placed`);
  },
  act: async (v, id) => {
    if (v === 'cancel' && !confirm('Cancel this order?')) return;
    try { await run(db.rpc('order_action', { p_order: id, p_action: v })); } finally { show(); }
  },
  auth: async () => {
    const email = val('email'), password = $('pass').value;
    if (!email || password.length < 8) return say('Enter your email and a password of 8 or more characters');
    if (!signup) await run(db.auth.signInWithPassword({ email, password }));
    else {
      if (!val('name') || val('tel').length < 7) return say('Enter your name and phone number');
      const d = await run(db.auth.signUp({ email, password, options: { data: { full_name: val('name'), phone: val('tel'), role: val('role') }, emailRedirectTo: location.origin } }));
      if (!d.session) { signup = false; show(); return say('Check your email to confirm, then sign in'); }
    }
    location.reload();
  },
  signout: async () => {
    if (watchId !== null) { stopSharing(); await db.rpc('stop_location'); }
    // Stop this phone getting notifications for the account that is leaving.
    try {
      const s = canPush() && await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (s) { await db.rpc('drop_push', { p_endpoint: s.endpoint }); await s.unsubscribe(); }
    } catch (e) { console.error(e); }
    await db.auth.signOut(); location.reload();
  },
  track: (v, id) => { trackId = id; tab = 'track'; show(); scrollTo(0, 0); },
  liveOn: () => {
    if (!$('consent').checked) return say('Tick the box to agree first');
    try { localStorage.setItem('okoLive', me.id); } catch (e) {}
    startSharing(); show();
  },
  liveOff: () => stopSharing(true),
  account: async (status, id) => {
    const words = { active: 'Restore this account?', frozen: 'Freeze this account?', suspended: 'Suspend this account?', removed: 'Remove this account? The user will be told it has been removed.' };
    if (!confirm(words[status])) return;
    await run(db.rpc('set_account_status', { p_user: id, p_status: status, p_reason: val('why-' + id) }));
    say('Account updated'); show();
  },
  saveProfile: async () => { await saveProfile({ full_name: val('pname'), phone: val('pphone'), bio: val('pbio') }); showFace(); say('Profile saved'); },
  removePhoto: async () => {
    if (!confirm('Remove your photo?')) return;
    const old = me.avatar;
    await saveProfile({ avatar: '' }); await db.storage.from('avatars').remove([old]); show();
  },
  savePassword: async () => {
    const current = $('oldpass').value, next = $('newpass').value;
    if (next.length < 8) return say('Use 8 or more characters');
    const check = await db.auth.signInWithPassword({ email: user.email, password: current });
    if (check.error) return say('Your current password is wrong');
    await run(db.auth.updateUser({ password: next }));
    $('oldpass').value = $('newpass').value = ''; say('Password updated');
  },
  peek: id => {
    const box = $(id), show = box.type === 'password', button = box.nextElementSibling;
    box.type = show ? 'text' : 'password';
    button.textContent = show ? '🙈 Hide' : '👁️ Show';
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  },
  forgot: async () => {
    const email = val('email');
    if (!/^\S+@\S+\.\S+$/.test(email)) return say('Type your email above, then tap Forgot password');
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
    if (error) return say(error.status === 429 ? 'Too many tries. Wait a while and try again.' : 'We could not send the email. Please contact the OkoConnect admin.');
    say('If that email has an account, a reset link is on its way');
  },
  setPassword: async () => {
    const next = $('rpass').value;
    if (next.length < 8) return say('Use 8 or more characters');
    await run(db.auth.updateUser({ password: next }));
    recovering = false; history.replaceState(null, '', location.pathname);
    tab = 'home'; show(); say('Password changed. You are signed in.');
  },
  news: () => { tab = 'news'; show(); scrollTo(0, 0); },
  pushOn: async () => {
    if (await Notification.requestPermission() !== 'granted') return say('Notifications are blocked. Allow them in your browser settings.');
    const { key } = await callAnnounce({ action: 'key' });
    const reg = await navigator.serviceWorker.ready;
    await savePush(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    say('Notifications are on'); show();
  },
  announce: async () => {
    const title = val('atitle'), body = val('abody');
    if (!title || !body) return say('Add a title and a message');
    if (!confirm('Send this to everyone?')) return;
    const { sent } = await callAnnounce({ action: 'send', title, body });
    say(`Sent. ${sent} phone${sent === 1 ? '' : 's'} notified`); show();
  },
  delNotice: async (v, id) => { if (confirm('Delete this announcement?')) { await run(db.from('announcements').delete().eq('id', id)); show(); } },
  install: async () => {
    if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; return; }
    alert(onApple() ? 'On iPhone or iPad:\n1. Open this page in Safari\n2. Tap the Share button\n3. Tap "Add to Home Screen"'
      : 'Open your browser menu (⋮), then tap "Install app" or "Add to Home screen".');
  },
  installHide: () => { $('install').hidden = true; },
  saveShop: async () => {
    const other = val('bservice') === 'other';
    const row = { business_name: val('bname'), service: val('bservice'), address: val('baddr'), is_open: val('bopen') === '1',
      title: other ? val('ctitle') : '', description: other ? val('cdesc') : '', icon: other ? val('cicon') : '' };
    if (other && row.title.length < 3) return say('Give your service a name');
    if (other && row.description.length < 30) return say('Describe your service in at least 30 letters');
    if (row.business_name.length < 2) return say('Enter your business name');
    const found = await run(db.from('vendors').select('id').eq('id', me.id).maybeSingle());
    await run(found ? db.from('vendors').update(row).eq('id', me.id) : db.from('vendors').insert({ id: me.id, ...row }));
    say(other ? 'Saved. The admin will review it' : 'Saved'); show();
  },
  addItem: async () => {
    const name = val('iname'), price = parseInt(val('iprice'), 10);
    if (!name || !(price > 0)) return say('Enter the item name and price');
    await run(db.from('items').insert({ vendor_id: me.id, name, price })); show();
  },
  toggle: async (v, id) => { await run(db.from('items').update({ available: v === 'true' }).eq('id', id)); show(); },
  remove: async (v, id) => { if (confirm('Remove this item?')) { await run(db.from('items').delete().eq('id', id)); show(); } },
  adminGo: (v, id) => { adminView = v; if (id) orderFilter = id; drawAdmin(); scrollTo(0, 0); },
  assign: async (v, id) => { await run(db.rpc('assign_rider', { p_order: id, p_rider: $('r-' + id).value })); say('Rider assigned'); show(); },
  csv: () => downloadOrders(),
  listing: async (v, id) => { await run(db.rpc('set_listing', { p_vendor: id, p_listed: v === 'true' })); show(); },
  approve: async (v, id) => { await run(db.rpc('set_approval', { p_user: id, p_approved: v === 'true' })); show(); },
  saveFees: async () => {
    const row = { bank_details: val('bank') };
    for (const k of FEES) row['fee_' + k] = Math.max(0, parseInt(val('fee_' + k), 10) || 0);
    await run(db.from('settings').update(row).eq('id', 1)); fees = { ...fees, ...row }; say('Saved');
  }
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  b.disabled = true;
  try { await actions[b.dataset.do](b.dataset.v, b.dataset.id); }
  catch (err) { console.error(err); }
  finally { b.disabled = false; }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (linkFailed) setTimeout(() => say('That reset link has expired. Ask for a new one.'), 3000);
start().catch(e => { console.error(e); app.innerHTML = '<p>Could not load. Check your internet and reload.</p>'; });
