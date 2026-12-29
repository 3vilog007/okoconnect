const app = document.getElementById('app'), nav = document.getElementById('nav');
if (!window.supabase) { app.innerHTML = '<p>No internet connection. Check your data and reload.</p>'; throw new Error('offline'); }
// The publishable key is safe to share: database rules control access.
const db = supabase.createClient('https://myznyxyjdwkvwvjigxqj.supabase.co', 'sb_publishable_f7xIf3mbshBgVKH0r0mgyw_ezG6JiPU');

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
  $('who').textContent = me ? (me.full_name || 'My account') : '';
  tab = !me ? 'home' : me.role === 'customer' ? 'home' : 'work';
  if (me) db.channel('orders').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, liveUpdate).subscribe();
  show();
}
// Refresh order lists live, but never while someone is typing.
function liveUpdate() {
  if ((tab === 'orders' || tab === 'work') && !app.contains(document.activeElement?.closest?.('input,textarea,select'))) show();
}

function show() {
  const tabs = [['home', 'Order']];
  if (me) {
    tabs.push(['orders', 'My orders']);
    if (me.role !== 'customer') tabs.push(['work', { vendor: 'My business', rider: 'Jobs', admin: 'Admin' }[me.role]]);
  }
  tabs.push(['account', me ? 'Account' : 'Sign in']);
  nav.innerHTML = tabs.map(([k, t]) => `<button data-do="tab" data-v="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('');
  ({ home, orders, work, account })[tab]().catch(e => console.error(e));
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
  if (tab !== 'home') return;
  const shopCard = v => `<button class="shop" data-do="shop" data-v="${v.id}" data-id="${v.service}"
      data-text="${esc([v.business_name, v.address, NAMES[v.service], v.title, v.description, ...v.items.map(i => i.name)].join(' ').toLowerCase())}">
    <i>${vIcon(v)}</i><span><b>${esc(v.business_name)}</b><br><span class="m" style="padding:0">${vKind(v)} · from ${money(Math.min(...v.items.filter(i => i.available).map(i => i.price)))}</span></span></button>`;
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
    ${rail ? `<h2 id="shops">${vendors.length ? 'Shops and services in Oko' : 'Join OkoConnect'}</h2><div class="rail">${rail}</div><p class="m" id="none" hidden>No shop matches your search.</p>` : ''}
    ${me ? '' : `<h2>How it works</h2><div class="steps">
      <div class="card"><i>🔎</i><h3>1. Choose</h3><p class="m">Pick a service or search for what you need.</p></div>
      <div class="card"><i>📝</i><h3>2. Order or book</h3><p class="m">Add your address and phone number.</p></div>
      <div class="card"><i>✅</i><h3>3. Get it done</h3><p class="m">Follow the status. Pay by cash or transfer.</p></div></div>
    <div class="banner"><h2>Got something to offer?</h2><p>Sell, repair, hire out or ride. Put your business on OkoConnect.</p>
      <button class="btn" data-do="join" data-v="vendor">List my business</button><button class="btn s" data-do="join" data-v="rider">Ride with us</button></div>`}`;

  setupSlides();
  app.querySelectorAll('.rail').forEach(dragScroll);
  $('q').addEventListener('input', filterShops);
  $('q').addEventListener('keydown', e => { if (e.key === 'Enter') actions.search(); });

  if (!service) return;
  if (service === 'parcel') return checkout();
  $('list').innerHTML = list.length ? list.map(v => `<div class="card" id="v-${v.id}"><h3>${vIcon(v)} ${esc(v.business_name)}</h3>${v.service === 'other' ? `<p><b>${esc(v.title)}</b></p><p>${esc(v.description)}</p>` : ''}<p class="m">${esc(v.address)}</p>` +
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
    <p><b>${money(o.total)}</b> <span class="m">${RIDER.includes(o.service) ? `(delivery ${money(o.delivery_fee)}) ` : ''}· ${o.payment_method === 'cash' ? 'Cash' : 'Transfer'} · ${o.paid ? 'Paid' : 'Not paid'}</span></p>${buttons}</div>`;
}
const act = (o, a, label, style = '') => `<button class="btn ${style}" data-do="act" data-v="${a}" data-id="${o.id}">${label}</button>`;
const getOrders = () => db.from('orders').select('*').order('created_at', { ascending: false }).limit(100);

async function orders() {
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
  const all = await run(getOrders());
  if (tab !== 'work') return;
  const mine = all.filter(o => o.rider_id === me.id), open = all.filter(o => !o.rider_id && RIDER.includes(o.service) && ['accepted', 'ready'].includes(o.status) && o.customer_id !== me.id);
  app.innerHTML = `<h2>Available jobs</h2>` + (open.map(o => orderCard(o, act(o, 'claim', 'Take this job'))).join('') || '<div class="card">No jobs right now.</div>') +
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
      ${['vendor', 'rider'].includes(p.role) ? `<button class="btn ${p.approved ? 'r' : ''}" data-do="approve" data-id="${p.id}" data-v="${!p.approved}">${p.approved ? 'Suspend' : 'Approve'}</button>` : ''}</div>`;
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

/* ---------- Account ---------- */
async function account() {
  if (me) {
    app.innerHTML = `<div class="card"><h3>${esc(me.full_name)}</h3><p>${esc(user.email)}<br>${esc(me.phone)}</p><p class="m">Account type: ${me.role}</p>
      <button class="btn s w" data-do="signout">Sign out</button></div>`;
    return;
  }
  app.innerHTML = `<div class="card"><h2>${signup ? 'Create account' : 'Sign in'}</h2>
    ${signup ? `<label for="name">Full name</label><input id="name" maxlength="80" autocomplete="name">
      <label for="tel">Phone number</label><input id="tel" type="tel" maxlength="20" autocomplete="tel">
      <label for="role">I want to</label><select id="role"><option value="customer">Order things</option><option value="vendor" ${joinAs === 'vendor' ? 'selected' : ''}>Sell goods or offer a service</option><option value="rider" ${joinAs === 'rider' ? 'selected' : ''}>Deliver as a rider</option></select>` : ''}
    <label for="email">Email</label><input id="email" type="email" autocomplete="email">
    <label for="pass">Password</label><input id="pass" type="password" minlength="8" autocomplete="${signup ? 'new-password' : 'current-password'}">
    <button class="btn w" data-do="auth">${signup ? 'Create account' : 'Sign in'}</button>
    <button class="btn s w" data-do="swap">${signup ? 'I already have an account' : 'Create a new account'}</button></div>`;
}

/* ---------- Buttons ---------- */
const actions = {
  tab: v => { tab = v; show(); },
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
  signout: async () => { await db.auth.signOut(); location.reload(); },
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
start().catch(e => { console.error(e); app.innerHTML = '<p>Could not load. Check your internet and reload.</p>'; });
