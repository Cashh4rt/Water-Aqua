// Supabase project details (publishable key only, never the secret key)
const URL_ = 'https://pjtncmozfsxvmkmobvyc.supabase.co';
const KEY = 'sb_publishable_a_nb1ZtiKZxnXGohG5gX6w_s-Zog_Pa';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const peso = n => '₱' + Number(n).toLocaleString('en-PH', {minimumFractionDigits: 2});
const STATUS = ['pending', 'delivering', 'delivered', 'cancelled'];
let user, admin = false, orders = [], products = [], expenses = [], people = [], stationName = '', stationId, charts = {};

const check = r => { if (r.error) { alert(r.error.message); throw r.error; } return r.data; };

let signingUp = false;
$('signup').onclick = () => {
  signingUp = !signingUp;
  $('extra').hidden = $('pass2').hidden = !signingUp;
  setRequired();
  $('authTitle').textContent = signingUp ? 'Create your account' : 'Log in';
  $('go').textContent = signingUp ? 'Create account' : 'Log in';
  $('signup').textContent = signingUp ? 'I already have an account' : 'Create an account';
};
function setRequired() {
  const owner = $('type').value === 'owner';
  $('station').hidden = owner; $('sname').hidden = !owner;
  ['full', 'rphone', 'raddress', 'pass2'].forEach(id => $(id).required = signingUp);
  $('station').required = signingUp && !owner;
  $('sname').required = signingUp && owner;
}
$('type').onchange = setRequired;
async function loadStations() {
  const list = check(await db.from('stations').select('id,name').order('name'));
  $('station').innerHTML = '<option value="">Select your water station</option>' + list.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  return list;
}
$('login').onsubmit = async e => {
  e.preventDefault();
  const email = $('email').value, password = $('pass').value;
  if (signingUp && password !== $('pass2').value) return alert('Passwords do not match.');
  $('go').disabled = true;
  try {
    if (!signingUp) check(await db.auth.signInWithPassword({email, password}));
    else {
      const owner = $('type').value === 'owner', station_name = $('sname').value.trim();
      if (owner) {
        const list = await loadStations();
        if (!station_name || list.some(s => s.name.toLowerCase() === station_name.toLowerCase())) return alert('Enter a station name that is not yet taken.');
      }
      const d = check(await db.auth.signUp({email, password, options: {data: {account: $('type').value, station_id: $('station').value, station_name, full_name: $('full').value, phone: $('rphone').value, address: $('raddress').value}}}));
      if (!d.session) return alert('Check your email to confirm your account, then log in.');
    }
    await start();
  } finally { $('go').disabled = false; }
};
$('out').onclick = async () => { await db.auth.signOut(); location.reload(); };

async function start() {
  const {data} = await db.auth.getSession();
  if (!data.session) return;
  user = data.session.user;
  const p = check(await db.from('profiles').select('*, stations(name)').eq('id', user.id).single());
  admin = p.role === 'admin';
  stationId = p.station_id;
  stationName = p.stations?.name || 'Water Refilling Station';
  document.querySelector('header b').textContent = stationName;
  $('auth').hidden = true; $('app').hidden = $('who').hidden = false;
  $('app').classList.toggle('admin', admin);
  $('name').textContent = (p.full_name || user.email) + (admin ? ' (Admin)' : '');
  $('cname').value = admin ? 'Walk-in' : p.full_name || '';
  if (!admin) { $('phone').value = p.phone || ''; $('address').value = p.address || ''; }
  $('formTitle').textContent = admin ? 'New walk-in or phone order' : 'Order water';
  $('mine').hidden = admin;
  const tabs = admin ? [['dash','📊 Dashboard'],['manage','📦 Orders'],['order','🛒 New sale'],['history','🧾 Sales history'],['report','📅 Yearly report'],['expenses','💸 Expenses'],['prices','🏷️ Products'],['accounts','👥 Accounts']] : [['order','Order']];
  $('tabs').innerHTML = tabs.map(t => `<button data-t="${t[0]}">${t[1]}</button>`).join('');
  show(tabs[0][0]);
  await load();
}

function show(id) {
  document.querySelectorAll('.page').forEach(el => el.hidden = el.id !== id);
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === id));
}
$('tabs').onclick = e => e.target.dataset.t && show(e.target.dataset.t);

// Supabase returns up to 1,000 rows per request, so read in pages
async function fetchAll(name) {
  let all = [];
  for (let i = 0; ; i += 1000) {
    const rows = check(await db.from(name).select('*').order('id', {ascending: false}).range(i, i + 999));
    all = all.concat(rows);
    if (rows.length < 1000) return all;
  }
}

async function load() {
  products = check(await db.from('products').select('*').order('id'));
  orders = await fetchAll('orders');
  if (admin) expenses = await fetchAll('expenses');
  if (admin) people = await fetchAll('profiles');
  render();
}

const table = (head, rows) => `<tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>` +
  (rows.join('') || `<tr><td colspan="${head.length}">No records yet.</td></tr>`);
const date = o => new Date(o.created_at).toLocaleDateString('en-PH');

function render() {
  const picked = $('product').value;
  $('product').innerHTML = products.filter(p => p.active).map(p => `<option value="${p.id}">${esc(p.name)} (${peso(p.price)})</option>`).join('');
  if (products.some(p => p.active && p.id == picked)) $('product').value = picked;
  $('cards').innerHTML = products.filter(p => p.active).map(p => `<button type="button" data-id="${p.id}">${esc(p.name)}<span>${peso(p.price)}</span></button>`).join('');
  total();
  $('myTable').innerHTML = table(['Date','Item','Qty','Total','Status','Action'], orders.map(o =>
    `<tr><td>${date(o)}</td><td>${esc(o.product_name)}</td><td>${o.qty}</td><td>${peso(o.total)}</td><td><span class="pill ${o.status}">${o.status}</span></td><td><button data-again="${o.id}">Reorder</button> ${o.status === 'pending' ? `<button data-cancel="${o.id}">Cancel</button>` : ''}</td></tr>`));
  if (!admin) return;
  // The 300 newest, plus every order still open
  $('allTable').innerHTML = table(['Date','Customer','Phone','Address','Item','Qty','Total','Status'],
    orders.filter((o, i) => i < 300 || o.status === 'pending' || o.status === 'delivering').map(o =>
    `<tr><td>${date(o)}</td><td>${esc(o.customer_name)}</td><td>${esc(o.phone)}</td><td>${esc(o.address)}</td><td>${esc(o.product_name)}</td><td>${o.qty}</td><td>${peso(o.total)}</td><td><select class="pill ${o.status}" data-id="${o.id}">${STATUS.map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>`));
  $('prodTable').innerHTML = table(['Product','Price','Available'], products.map(p =>
    `<tr><td>${esc(p.name)}</td><td><input type="number" min="0" step="0.01" value="${p.price}" data-id="${p.id}" data-f="price"></td><td><input type="checkbox" ${p.active ? 'checked' : ''} data-id="${p.id}" data-f="active"></td></tr>`));
  dashboard();
  history_();
  report();
  expenseList();
  accountList();
}

function total() {
  const p = products.find(p => p.id == $('product').value);
  document.querySelectorAll('#cards button').forEach(b => b.classList.toggle('on', b.dataset.id === $('product').value));
  $('total').textContent = peso(p ? p.price * $('qty').value : 0);
}
$('qty').oninput = total;
$('cards').onclick = e => {
  const b = e.target.closest('button');
  if (b) { $('product').value = b.dataset.id; total(); }
};
function toast(msg) {
  $('toast').textContent = msg; $('toast').hidden = false;
  setTimeout(() => $('toast').hidden = true, 3000);
}

$('orderForm').onsubmit = async e => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true;
  try {
    check(await db.from('orders').insert({user_id: user.id, product_id: $('product').value, qty: +$('qty').value,
      customer_name: $('cname').value, phone: $('phone').value, address: $('address').value}));
    $('qty').value = 1; await load(); toast('✓ Order placed');
  } finally { btn.disabled = false; }
};

$('allTable').onchange = async e => {
  check(await db.from('orders').update({status: e.target.value}).eq('id', e.target.dataset.id));
  load();
};
$('prodTable').onchange = async e => {
  const t = e.target;
  check(await db.from('products').update({[t.dataset.f]: t.type === 'checkbox' ? t.checked : t.value}).eq('id', t.dataset.id));
  load();
};
$('addProd').onsubmit = async e => {
  e.preventDefault();
  check(await db.from('products').insert({name: $('pname').value, price: $('pprice').value}));
  e.target.reset(); load();
};

const sum = list => list.reduce((a, o) => a + Number(o.total), 0);
function draw(id, type, labels, sets) {
  charts[id]?.destroy();
  Chart.defaults.color = getComputedStyle(document.body).getPropertyValue('--mute');
  charts[id] = new Chart($(id), {type, data: {labels, datasets: sets}, options: {maintainAspectRatio: false, borderRadius: 6}});
}

function dashboard() {
  const sold = orders.filter(o => o.status === 'delivered').map(o => ({...o, d: new Date(o.created_at)}));
  const now = new Date(), Y = now.getFullYear();
  const years = [...new Set([Y, ...sold.map(o => o.d.getFullYear())])].sort((a, b) => b - a);
  const sel = +$('year').value || Y;
  $('year').innerHTML = years.map(y => `<option ${y === sel ? 'selected' : ''}>${y}</option>`).join('');
  const inY = y => sold.filter(o => o.d.getFullYear() === y);
  const today = sold.filter(o => o.d.toDateString() === now.toDateString());
  const month = inY(Y).filter(o => o.d.getMonth() === now.getMonth());
  const kpi = [['Sales today', peso(sum(today)), today.length + ' delivered'],
    ['Sales this month', peso(sum(month)), month.length + ' delivered'],
    [`Sales in ${sel}`, peso(sum(inY(sel))), 'Average order ' + peso(sum(inY(sel)) / (inY(sel).length || 1))],
    ['Open orders', orders.filter(o => o.status === 'pending' || o.status === 'delivering').length, 'Pending or delivering']];
  $('kpis').innerHTML = kpi.map(k => `<div class="box"><small>${k[0]}</small><strong>${k[1]}</strong><small>${k[2]}</small></div>`).join('');

  const months = y => Array.from({length: 12}, (_, m) => sum(inY(y).filter(o => o.d.getMonth() === m)));
  draw('cMonth', 'bar', 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '), [
    {label: sel - 1, data: months(sel - 1), backgroundColor: '#9fcdee'},
    {label: sel, data: months(sel), backgroundColor: '#0878c9'}]);
  const days = Array.from({length: 14}, (_, i) => new Date(Y, now.getMonth(), now.getDate() - 13 + i));
  draw('cDay', 'line', days.map(d => d.toLocaleDateString('en-PH', {month: 'short', day: 'numeric'})), [
    {label: 'Sales', data: days.map(d => sum(sold.filter(o => o.d.toDateString() === d.toDateString()))), borderColor: '#0878c9', backgroundColor: '#0878c933', fill: true, tension: .35}]);
  const names = [...new Set(inY(sel).map(o => o.product_name))];
  draw('cProd', 'doughnut', names, [{label: 'Sales in ' + sel, data: names.map(n => sum(inY(sel).filter(o => o.product_name === n))), backgroundColor: ['#0878c9','#0c8f84','#6260d6','#e07b1f','#d6457a','#8aa4b8']}]);
  $('years').innerHTML = table(['Year','Orders','Units','Sales','Growth'], years.map(y => {
    const list = inY(y), prev = sum(inY(y - 1));
    const growth = prev ? ((sum(list) - prev) / prev * 100).toFixed(1) + '%' : 'n/a';
    return `<tr><td>${y}${y === Y ? ' (to date)' : ''}</td><td>${list.length}</td><td>${list.reduce((a, o) => a + o.qty, 0)}</td><td>${peso(sum(list))}</td><td>${growth}</td></tr>`;
  }));
}
$('year').onchange = dashboard;
$('refresh').onclick = load;
$('csv').onclick = () => saveCSV(orders);
function saveCSV(list) {
  const cell = v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const cols = ['created_at','customer_name','phone','address','product_name','qty','price','total','status'];
  const text = [cols, ...list.map(o => cols.map(c => o[c]))].map(r => r.map(cell).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], {type: 'text/csv'}));
  a.download = 'sales.csv'; a.click();
}
// Client: reorder or cancel
$('myTable').onclick = async e => {
  const {again, cancel} = e.target.dataset;
  if (again) {
    const o = orders.find(o => o.id == again);
    if (products.some(p => p.active && p.id == o.product_id)) $('product').value = o.product_id;
    else return toast('That product is no longer available');
    $('qty').value = o.qty; $('phone').value = o.phone || ''; $('address').value = o.address || '';
    total(); toast('Order copied. Press Place order.');
  }
  if (cancel && confirm('Cancel this order?')) {
    check(await db.rpc('cancel_order', {order_id: +cancel}));
    load();
  }
};

// Sales history
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const delivered = () => orders.filter(o => o.status === 'delivered');
const yearOf = o => new Date(o.created_at).getFullYear();
const allYears = () => [...new Set([new Date().getFullYear(), ...delivered().map(yearOf), ...expenses.map(x => +x.spent_on.slice(0, 4))])].sort((a, b) => b - a);
function options(id, list, first) {
  const old = $(id).value;
  $(id).innerHTML = (first ? `<option value="">${first}</option>` : '') + list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  if ([...$(id).options].some(o => o.value === old)) $(id).value = old;
}
function filtered() {
  const y = $('hYear').value, m = $('hMonth').value, q = $('hFind').value.toLowerCase();
  return delivered().filter(o => (!y || yearOf(o) == y) && (m === '' || new Date(o.created_at).getMonth() == m) && o.customer_name.toLowerCase().includes(q));
}
function history_() {
  options('hYear', allYears().map(y => [y, y]), 'All years');
  options('hMonth', MONTHS.map((n, i) => [i, n]), 'All months');
  const list = filtered();
  $('hSum').innerHTML = `<b>${peso(sum(list))}</b> from ${list.length} delivered orders${list.length > 500 ? ' (showing 500, export to see all)' : ''}`;
  $('hTable').innerHTML = table(['Receipt no.','Date','Customer','Item','Qty','Total',''], list.slice(0, 500).map(o =>
    `<tr><td>${o.id}</td><td>${date(o)}</td><td>${esc(o.customer_name)}</td><td>${esc(o.product_name)}</td><td>${o.qty}</td><td>${peso(o.total)}</td><td><button data-receipt="${o.id}">Print receipt</button></td></tr>`));
}
$('hYear').onchange = $('hMonth').onchange = $('hFind').oninput = history_;
$('hCsv').onclick = () => saveCSV(filtered());
$('hTable').onclick = e => {
  const o = orders.find(o => o.id == e.target.dataset.receipt);
  if (!o) return;
  const w = window.open('', '_blank');
  if (!w) return toast('Allow pop-ups to print');
  w.document.write(`<body style="font:14px monospace;max-width:280px"><h3>${esc(stationName)}</h3><p>Receipt no. ${o.id}<br>${date(o)}<br>${esc(o.customer_name)}</p><hr><p>${esc(o.product_name)}<br>${o.qty} x ${peso(o.price)}</p><h3>Total: ${peso(o.total)}</h3><p>Thank you!</p>`);
  w.document.close(); w.print();
};

// Yearly report with profit
function report() {
  options('rYear', allYears().map(y => [y, y]));
  const y = +$('rYear').value;
  const sales = delivered().filter(o => yearOf(o) === y);
  const costs = expenses.filter(x => +x.spent_on.slice(0, 4) === y);
  const row = (name, s, c, tag = 'td') => {
    const inc = sum(s), out = c.reduce((a, x) => a + Number(x.amount), 0);
    return `<tr>${[name, s.length, s.reduce((a, o) => a + o.qty, 0), peso(inc), peso(out), peso(inc - out)].map(v => `<${tag}>${v}</${tag}>`).join('')}</tr>`;
  };
  $('rTable').innerHTML = table(['Month','Orders','Units','Sales','Expenses','Net profit'],
    MONTHS.map((n, m) => row(n, sales.filter(o => new Date(o.created_at).getMonth() === m), costs.filter(x => +x.spent_on.slice(5, 7) === m + 1)))
    .concat(row('Total ' + y, sales, costs, 'th')));
}
$('rYear').onchange = report;

// Expenses
function expenseList() {
  const list = [...expenses].sort((a, b) => b.spent_on.localeCompare(a.spent_on));
  $('eTable').innerHTML = table(['Date','Description','Amount',''], list.map(x =>
    `<tr><td>${x.spent_on}</td><td>${esc(x.description)}</td><td>${peso(x.amount)}</td><td><button data-del="${x.id}">Delete</button></td></tr>`));
}
$('addExp').onsubmit = async e => {
  e.preventDefault();
  check(await db.from('expenses').insert({spent_on: $('edate').value, description: $('edesc').value, amount: $('eamt').value}));
  e.target.reset(); toast('✓ Expense saved'); load();
};
$('eTable').onclick = async e => {
  const id = e.target.dataset.del;
  if (id && confirm('Delete this expense?')) {
    check(await db.from('expenses').delete().eq('id', id));
    load();
  }
};

// Accounts
function accountList() {
  $('uTable').innerHTML = table(['Name','Email','Mobile','Address','Role'], people.map(u =>
    `<tr><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td>${esc(u.phone)}</td><td>${esc(u.address)}</td><td><select data-id="${u.id}" ${u.id === user.id ? 'disabled' : ''}>${['client','admin'].map(r => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td></tr>`));
}
$('uTable').onchange = async e => {
  const {id} = e.target.dataset, role = e.target.value;
  if (confirm(`Change this account to ${role}?`)) {
    check(await db.rpc('set_role', {target: id, new_role: role}));
    toast('✓ Role updated');
  }
  load();
};

// Admin creates accounts. A separate client keeps the admin logged in.
$('addUser').onsubmit = async e => {
  e.preventDefault();
  const form = e.target, btn = e.submitter, role = $('urole').value;
  btn.disabled = true;
  try {
    const temp = supabase.createClient(URL_, KEY, {auth: {persistSession: false, autoRefreshToken: false, storageKey: 'new-account'}});
    const d = check(await temp.auth.signUp({email: $('uemail').value, password: $('upass').value,
      options: {data: {account: 'client', station_id: stationId, full_name: $('uname').value, phone: $('uphone').value, address: $('uaddress').value}}}));
    if (!d.user || d.user.identities?.length === 0) return alert('That email is already registered.');
    if (role === 'admin') check(await db.rpc('set_role', {target: d.user.id, new_role: 'admin'}));
    form.reset(); toast('✓ Account created'); await load();
  } finally { btn.disabled = false; }
};

loadStations();
start();