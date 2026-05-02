const { dailyStats = [], customers = [], sourceWorkbook = '', sourceSheet = '' } = window.ACCOUNTING_DATA || {};
const $ = (id) => document.getElementById(id);
const page = document.body.dataset.page;
const AUTH_KEY = 'eoAuthUser';
function currentPageFile() { return location.pathname.split('/').pop() || 'daily.html'; }
const today = '2026-05-01';

function safeStorage(type = 'session') {
  try {
    const storage = type === 'local' ? window.localStorage : window.sessionStorage;
    const testKey = '__eo_test__';
    storage.setItem(testKey, '1');
    storage.removeItem(testKey);
    return storage;
  } catch (e) {
    return null;
  }
}
function getAuthUser() {
  const session = safeStorage('session');
  const local = safeStorage('local');
  const raw = session?.getItem(AUTH_KEY) || local?.getItem(AUTH_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function setAuthUser(user) {
  const payload = JSON.stringify(user);
  safeStorage('session')?.setItem(AUTH_KEY, payload);
  safeStorage('local')?.setItem(AUTH_KEY, payload);
}
function clearAuthUser() {
  safeStorage('session')?.removeItem(AUTH_KEY);
  safeStorage('local')?.removeItem(AUTH_KEY);
}
function readAuditLogs() {
  const local = safeStorage('local');
  if (!local) return [];
  try { return JSON.parse(local.getItem('eoLoginAuditLogs') || '[]'); } catch (e) { return []; }
}
function saveAuditLog(row) {
  const local = safeStorage('local');
  if (!local) return;
  const logs = readAuditLogs();
  logs.unshift(row);
  local.setItem('eoLoginAuditLogs', JSON.stringify(logs.slice(0, 80)));
}
function deviceLabel() {
  const ua = navigator.userAgent || '';
  if (/Edg\//.test(ua)) return 'Windows Edge';
  if (/Chrome\//.test(ua)) return 'Windows Chrome';
  if (/Safari\//.test(ua) && /Mobile/.test(ua)) return 'Mobile Safari';
  if (/Safari\//.test(ua)) return 'Safari';
  if (/Firefox\//.test(ua)) return 'Firefox';
  return navigator.platform || 'Browser';
}
function requireAuth() {
  if (page === 'login') return true;
  if (getAuthUser()) return true;
  const next = currentPageFile() === 'index.html' ? 'daily.html' : currentPageFile();
  location.replace(`login.html?next=${encodeURIComponent(next)}`);
  return false;
}
function handleDemoLogin(btn) {
  const panel = btn.closest('.login-panel');
  const accountInput = panel?.querySelector('input[type="text"]');
  const role = btn.dataset.role || '會員';
  const account = (accountInput?.value || (role === '管理層' ? 'manager.alice' : 'member.eo001')).trim();
  const user = {
    account,
    role,
    loginAt: new Date().toLocaleString('zh-TW', { hour12: false }),
    location: '本機原型 / 127.0.0.1',
    device: deviceLabel()
  };
  setAuthUser(user);
  saveAuditLog([user.loginAt, user.account, user.role, user.location, user.device, '成功']);
  location.href = new URLSearchParams(location.search).get('next') || 'daily.html';
}
function logout() {
  const user = getAuthUser();
  if (user) {
    saveAuditLog([new Date().toLocaleString('zh-TW', { hour12: false }), user.account, user.role, user.location || '本機原型', user.device || deviceLabel(), '登出']);
  }
  clearAuthUser();
  location.href = 'login.html';
}
function isManager(user = getAuthUser()) { return user?.role === '管理層'; }
function memberCustomerId(user = getAuthUser()) {
  const account = (user?.account || '').toLowerCase();
  const match = account.match(/eo\s*0*(\d+)/i);
  if (match) return `EO${String(Number(match[1])).padStart(3, '0')}`;
  return 'EO001';
}
function visibleCustomers() {
  if (isManager()) return customers;
  const ownId = memberCustomerId();
  return customers.filter(c => c.id === ownId);
}
function num(n) { return Number(n || 0); }
function money(n) { return `${num(n).toLocaleString('zh-TW', { maximumFractionDigits: 2 })} 萬`; }
function outAmount(c) { return num(c.outAmount ?? c.paid); }
function dateAdd(iso, days) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
function dateLabel(iso) {
  if (!iso) return '依排程';
  return iso.replace('2026-', '').replace('-', '/').replace(/^0/, '').replace('/0', '/');
}
function shortDate(iso) { return dateLabel(iso); }
function compareDate(a, b) {
  if (!a) return -1;
  return new Date(`${a}T00:00:00`).getTime() - new Date(`${b}T00:00:00`).getTime();
}
function isSameDay(a, b) { return !!a && compareDate(a, b) === 0; }
function isBeforeDay(a, b) { return !a || compareDate(a, b) < 0; }
function isOnOrBeforeDay(a, b) { return !a || compareDate(a, b) <= 0; }
function statusClass(s) {
  if (s === '正常') return 'ok';
  if (s === '催收') return 'danger';
  return 'watch';
}
function toast(message) {
  const box = $('toastText');
  if (!box || !window.bootstrap) return;
  box.textContent = message;
  bootstrap.Toast.getOrCreateInstance($('appToast')).show();
}
function findDailyByDate(iso) {
  const label = dateLabel(iso);
  const exact = dailyStats.find(d => String(d.label) === label);
  if (exact) return exact;
  const range = dailyStats.find(d => String(d.label).includes('-') && String(d.label).split('-').some(x => x.trim() === label));
  return range || dailyStats[dailyStats.length - 1] || {};
}
function customerSource(c, iso) {
  if (isSameDay(c.endDate, iso)) return '當日應收';
  if (isBeforeDay(c.endDate, iso)) return '累積未收';
  return '尚未到期';
}
function receivableCustomers(iso) {
  return visibleCustomers().filter(c => num(c.balance) > 0 && isOnOrBeforeDay(c.endDate, iso));
}
function dueTodayCustomers(iso) {
  return visibleCustomers().filter(c => num(c.balance) > 0 && isSameDay(c.endDate, iso));
}
function carryCustomers(iso) {
  return visibleCustomers().filter(c => num(c.balance) > 0 && isBeforeDay(c.endDate, iso));
}
function calcTotals(iso = today) {
  const list = visibleCustomers();
  const carry = carryCustomers(iso).reduce((sum, c) => sum + num(c.balance), 0);
  const dueToday = dueTodayCustomers(iso).reduce((sum, c) => sum + num(c.balance), 0);
  const paid = list.reduce((sum, c) => sum + num(c.paid), 0);
  const allBalance = list.reduce((sum, c) => sum + num(c.balance), 0);
  const selected = findDailyByDate(iso);
  const computedCheck = num(selected.票面) + num(selected.現金餘) + num(selected.銀行) + num(selected.庫存) - num(selected.損害) - num(selected.總開銷);
  const diff = Math.abs(computedCheck - num(selected.核算值));
  return { carry, dueToday, actual: carry + dueToday, paid, allBalance, selected, computedCheck, diff };
}
function kpiCard(icon, label, value, note, cls = '') {
  return `<article class="kpi-card ${cls}"><i class="bi ${icon}"></i><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`;
}
function renderSidebar() {
  const target = $('appSidebar');
  if (!target || page === 'login') return;
  const user = getAuthUser();
  const current = currentPageFile() === 'index.html' ? 'daily.html' : currentPageFile();
  const nav = [
    ['daily.html', 'bi-calendar2-check', '每日帳表', 'manager'],
    ['tomorrow.html', 'bi-calendar-plus', '明日帳款', 'manager'],
    ['customers.html', 'bi-people', '客戶資料', 'all'],
    ['payments.html', 'bi-cash-coin', '繳款紀錄', 'all'],
    ['audit.html', 'bi-shield-lock', '登入稽核', 'manager']
  ].filter(row => row[3] !== 'manager' || isManager(user));
  target.innerHTML = `<aside class="side-rail">
    <div class="brand-mark"><span class="brand-icon"><i class="bi bi-cash-stack"></i></span><div><strong>EO 帳款系統</strong><small>分頁作業版</small></div></div>
    ${nav.map(([href, icon, label]) => `<a class="rail-link ${current === href ? 'active' : ''}" href="${href}"><i class="bi ${icon}"></i>${label}</a>`).join('')}
    <div class="login-card"><span class="chip ${user.role === '會員' ? 'soft' : ''}"><i class="bi ${user.role === '會員' ? 'bi-person-badge' : 'bi-person-gear'}"></i> ${user.role}</span><strong>${user.account}</strong><small>登入時間：${user.loginAt || '目前工作階段'}<br>裝置：${user.device || 'Browser'}</small><button class="btn btn-sm btn-outline-dark rounded-pill" id="logoutBtn"><i class="bi bi-box-arrow-right"></i> 登出</button></div>
  </aside>`;
}
function renderLoginSummary() {
  const user = getAuthUser();
  if (!$('loginSummary') || !user) return;
  $('loginSummary').innerHTML = `<span class="chip ${user.role === '會員' ? 'soft' : ''}"><i class="bi ${user.role === '會員' ? 'bi-person-badge' : 'bi-person-gear'}"></i> ${user.role}</span><dl><div><dt>帳號</dt><dd>${user.account}</dd></div><div><dt>登入時間</dt><dd>${user.loginAt || '目前工作階段'}</dd></div><div><dt>裝置</dt><dd>${user.device || 'Browser'}</dd></div></dl><button class="btn btn-sm btn-outline-dark rounded-pill" id="logoutBtnTop"><i class="bi bi-box-arrow-right"></i> 登出</button>`;
}
function applyRoleVisibility() {
  const user = getAuthUser();
  if (isManager(user)) {
    document.querySelectorAll('[data-member-denied]').forEach(el => el.remove());
    return;
  }
  document.querySelectorAll('[data-manager-only="true"]').forEach(el => el.remove());
  document.querySelectorAll('[data-member-note]').forEach(el => {
    el.textContent = `會員模式：目前只顯示 ${memberCustomerId(user)} 自己的帳款、到期提醒與歷史繳款。`;
  });
}
function renderKpis(iso = today) {
  const t = calcTotals(iso);
  if ($('dailyKpis')) $('dailyKpis').innerHTML = [
    kpiCard('bi-receipt-cutoff', '實際應收', money(t.actual), '累積未收 + 當日到期應收'),
    kpiCard('bi-exclamation-diamond', '累積未收', money(t.carry), '已到期但尚未收清', 'warning'),
    kpiCard('bi-calendar-event', '當日應收', money(t.dueToday), '查詢日到期金額'),
    kpiCard('bi-check2-circle', '固定核算值', money(t.selected.核算值), t.diff < 0.01 ? '帳表正確' : `差異 ${t.diff.toFixed(2)} 萬`, t.diff < 0.01 ? 'good' : 'danger')
  ].join('');
}
function renderStatsList(iso) {
  const selected = findDailyByDate(iso);
  const t = calcTotals(iso);
  const rows = [
    ['日期', selected.label || dateLabel(iso)], ['總數', money(selected.總數)], ['利潤', money(selected.利潤)], ['票面', money(selected.票面)], ['損害', money(selected.損害)], ['現金餘', money(selected.現金餘)], ['銀行', money(selected.銀行)], ['庫存', money(selected.庫存)], ['總開銷', money(selected.總開銷)], ['固定核算值', money(selected.核算值)], ['系統計算值', money(t.computedCheck)], ['差異', `${t.diff.toFixed(2)} 萬`]
  ];
  if ($('dailyStatsList')) $('dailyStatsList').innerHTML = rows.map(([k, v]) => `<div class="stat-row"><span>${k}</span><strong>${v}</strong></div>`).join('');
}
function customerNameButton(c) {
  return `<button type="button" class="customer-link open-customer" data-id="${c.id}">${c.name}</button>`;
}
function renderDailyRows(iso) {
  const rows = receivableCustomers(iso).slice(0, 120);
  if ($('dailyCount')) $('dailyCount').textContent = `${rows.length} 筆`;
  if (!$('dailyDueRows')) return;
  $('dailyDueRows').innerHTML = rows.map(c => `<tr data-open-id="${c.id}"><td><strong>${c.id}</strong></td><td>${customerNameButton(c)}</td><td>${shortDate(c.endDate)}<br><small class="text-muted">${c.rawSchedule || '依排程'}</small></td><td class="text-end">${money(outAmount(c))}</td><td class="text-end">${money(c.faceAmount)}</td><td class="text-end">${money(c.paid)}</td><td class="text-end"><strong>${money(c.balance)}</strong></td><td>${customerSource(c, iso)}</td><td><span class="status-badge ${statusClass(c.status)}">${c.status}</span></td></tr>`).join('') || `<tr><td colspan="9" class="empty-row">此日期暫無到期或累積未收資料</td></tr>`;
}
function renderCustomers() {
  if (!$('customerRows')) return;
  const q = ($('customerSearch')?.value || '').trim().toLowerCase();
  const status = $('statusFilter')?.value || '';
  if (!isManager()) {
    $('customerSearch')?.setAttribute('placeholder', `會員僅能查詢 ${memberCustomerId()} 自己的帳款`);
    $('statusFilter')?.setAttribute('disabled', 'disabled');
  }
  const filtered = visibleCustomers().filter(c => (!status || c.status === status)).filter(c => !q || `${c.id} ${c.name} ${c.status} ${c.rawSchedule}`.toLowerCase().includes(q));
  $('customerRows').innerHTML = filtered.map(c => `<tr data-open-id="${c.id}"><td><strong>${c.id}</strong></td><td>${customerNameButton(c)}</td><td>${shortDate(c.endDate)}<br><small class="text-muted">${c.rawSchedule || '尚未設定排程'}</small></td><td class="text-end">${money(outAmount(c))}</td><td class="text-end">${money(c.faceAmount)}</td><td class="text-end">${money(c.paid)}</td><td class="text-end"><strong>${money(c.balance)}</strong></td><td><span class="status-badge ${statusClass(c.status)}">${c.status}</span></td><td><button type="button" class="btn btn-sm btn-outline-dark rounded-pill open-customer" data-id="${c.id}">查看</button></td></tr>`).join('') || `<tr><td colspan="9" class="empty-row">查無客戶資料</td></tr>`;
}
function currentCustomerById(id) {
  return visibleCustomers().find(c => c.id === id) || visibleCustomers()[0];
}
function historyFor(c) {
  const start = c.startDate || '2026-04-20';
  const first = Math.min(num(c.paid), num(c.perPay) || Math.max(num(c.paid) * 0.35, 0.1));
  const second = Math.max(num(c.paid) - first, 0);
  const records = [];
  if (first > 0) records.push({ date: start, amount: first, balance: Math.max(num(c.faceAmount) - first, 0), type: '首次繳款', note: '首次繳款 / 入帳' });
  if (second > 0) records.push({ date: dateAdd(start, 7), amount: second, balance: num(c.balance), type: '續繳', note: '續繳 / 部分收款' });
  if (num(c.balance) > 0) records.push({ date: c.endDate || dateAdd(start, 14), amount: num(c.balance), balance: num(c.balance), type: '未收餘額', note: '到期提醒 / 待收' });
  return records;
}
function openCustomer(id) {
  const c = currentCustomerById(id);
  if (!c) return;
  $('modalTitle').textContent = `${c.name}｜${c.id}`;
  $('customerProfile').innerHTML = `<span class="eyebrow">Profile</span><h3>${c.name} <small class="text-muted">${c.id}</small></h3><p>${c.rawSchedule || '尚未設定繳款週期'}。</p><div class="mini-grid"><div><span>電話</span><strong>${c.phoneMasked}</strong></div><div><span>負責業務</span><strong>${c.salesOwner}</strong></div><div><span>起始日</span><strong>${shortDate(c.startDate)}</strong></div><div><span>到期日</span><strong>${shortDate(c.endDate)}</strong></div><div><span>出金金額</span><strong>${money(outAmount(c))}</strong></div><div><span>票面金額</span><strong>${money(c.faceAmount)}</strong></div><div><span>實收金額</span><strong>${money(c.paid)}</strong></div><div><span>未收餘額</span><strong>${money(c.balance)}</strong></div><div><span>狀態</span><strong>${c.status}</strong></div></div>`;
  $('businessReport').innerHTML = `<div class="timeline-item"><strong>業務回報：${c.status === '正常' ? '帳款正常追蹤' : '需主動聯繫'}</strong><small>${c.status === '催收' ? '建議管理層確認承諾付款日，並標註下一次追蹤時間。' : '保留最近聯繫紀錄，避免漏收與重複催收。'}</small></div><div class="timeline-item"><strong>下一步：${num(c.balance) > 0 ? '到期前提醒' : '結案歸檔'}</strong><small>新增實收後會自動扣除未收餘額，並保留日期與金額紀錄。</small></div>`;
  const histories = historyFor(c);
  $('paymentHistory').innerHTML = histories.map(h => `<div class="timeline-item"><strong>${shortDate(h.date)}　${money(h.amount)}</strong><small>${h.type}｜餘額 ${money(h.balance)}｜${h.note}</small></div>`).join('') || '<div class="timeline-item"><small>尚無繳款紀錄</small></div>';
  bootstrap.Modal.getOrCreateInstance($('customerModal')).show();
}
function renderTomorrow(generate = false) {
  if (!$('tomorrowRows')) return;
  const base = $('baseDate')?.value || today;
  const next = dateAdd(base, 1);
  const list = visibleCustomers();
  const carry = carryCustomers(next).reduce((sum, c) => sum + num(c.balance), 0);
  const due = dueTodayCustomers(next).reduce((sum, c) => sum + num(c.balance), 0);
  const paid = list.reduce((sum, c) => sum + num(c.paid), 0);
  $('tomCarry').textContent = money(carry);
  $('tomDue').textContent = money(due);
  $('tomActual').textContent = money(carry + due);
  $('tomPaid').textContent = money(paid);
  $('tomorrowTitle').textContent = `${next} 明日帳款${generate ? '已產生' : '預覽'}`;
  $('tomorrowDesc').textContent = generate ? '已把累積未收帶入明日，並合併明日到期客戶的應收金額。' : '此區會依基準日期預覽隔日應收，可按下產生固定明日帳款表。';
  const rows = receivableCustomers(next).slice(0, 160);
  $('tomorrowRows').innerHTML = rows.map(c => `<tr data-open-id="${c.id}"><td><strong>${c.id}</strong></td><td>${customerNameButton(c)}</td><td>${shortDate(c.endDate)}</td><td>${c.rawSchedule || '依排程'}</td><td class="text-end">${money(c.balance)}</td><td class="text-end">${money(c.paid)}</td><td class="text-end"><strong>${money(c.balance)}</strong></td><td>${customerSource(c, next)}</td></tr>`).join('') || `<tr><td colspan="8" class="empty-row">明日暫無到期或累積未收資料</td></tr>`;
  if (generate) toast('明日帳款表已產生');
}
function allPaymentRecords() {
  return visibleCustomers().flatMap(c => historyFor(c).map(h => ({ ...h, id: c.id, name: c.name })));
}
function renderPayments() {
  if (!$('paymentRows')) return;
  const initialId = isManager() ? '' : memberCustomerId();
  if (initialId && !$('paymentSearch').dataset.initialized) {
    $('paymentSearch').value = initialId;
    $('paymentSearch').dataset.initialized = '1';
  }
  if (!isManager()) {
    $('paymentSearch')?.setAttribute('disabled', 'disabled');
    $('clearPaymentFilter')?.setAttribute('disabled', 'disabled');
  }
  const q = ($('paymentSearch').value || '').trim().toLowerCase();
  const rows = allPaymentRecords().filter(r => !q || `${r.id} ${r.name}`.toLowerCase().includes(q));
  $('paymentRows').innerHTML = rows.map(r => `<tr data-open-id="${r.id}"><td>${shortDate(r.date)}</td><td><strong>${r.id}</strong></td><td>${customerNameButton({ id: r.id, name: r.name })}</td><td>${r.type}</td><td class="text-end">${money(r.amount)}</td><td class="text-end">${money(r.balance)}</td><td>${r.note}</td></tr>`).join('') || `<tr><td colspan="7" class="empty-row">查無繳款紀錄</td></tr>`;
  const paid = rows.filter(r => r.type !== '未收餘額').reduce((s, r) => s + num(r.amount), 0);
  const uncollected = rows.filter(r => r.type === '未收餘額').reduce((s, r) => s + num(r.amount), 0);
  $('paymentKpis').innerHTML = [
    kpiCard('bi-list-check', '紀錄筆數', `${rows.length} 筆`, '依目前查詢條件'),
    kpiCard('bi-wallet2', '已收合計', money(paid), '不含未收餘額', 'good'),
    kpiCard('bi-exclamation-diamond', '未收合計', money(uncollected), '待收與到期提醒', 'warning'),
    kpiCard('bi-people', '客戶數', `${new Set(rows.map(r => r.id)).size} 位`, '有繳款或待收紀錄')
  ].join('');
}
const demoAuditLogs = [
  ['2026-05-01 09:12', 'member.eo001', '會員', '台中市 / 114.33.*.*', 'Android Chrome', '成功'],
  ['2026-05-01 09:28', 'manager.alice', '管理層', '台中市 / 36.235.*.*', 'Windows Chrome', '成功'],
  ['2026-05-01 10:04', 'staff.eo', '管理層', '台北市 / 61.220.*.*', 'Mac Safari', '成功'],
  ['2026-05-01 12:02', 'unknown.test', '未知', '海外 / 103.88.*.*', 'Linux Firefox', '拒絕']
];
function renderAudit() {
  if (!$('auditRows')) return;
  const q = ($('auditSearch')?.value || '').trim().toLowerCase();
  const role = $('auditRole')?.value || '';
  const rows = [...readAuditLogs(), ...demoAuditLogs].filter(r => (!role || r[2] === role)).filter(r => !q || r.join(' ').toLowerCase().includes(q));
  $('auditRows').innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td><strong>${r[1]}</strong></td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td><td><span class="status-badge ${r[5] === '成功' ? 'ok' : 'danger'}">${r[5]}</span></td></tr>`).join('') || `<tr><td colspan="6" class="empty-row">查無登入紀錄</td></tr>`;
  $('auditKpis').innerHTML = [
    kpiCard('bi-shield-check', '成功登入', `${rows.filter(r => r[5] === '成功').length} 筆`, '目前查詢範圍', 'good'),
    kpiCard('bi-x-octagon', '拒絕登入', `${rows.filter(r => r[5] !== '成功').length} 筆`, '異常登入須追蹤', 'danger'),
    kpiCard('bi-person-gear', '管理層', `${rows.filter(r => r[2] === '管理層').length} 筆`, '後台登入紀錄'),
    kpiCard('bi-phone', '裝置種類', `${new Set(rows.map(r => r[4])).size} 種`, '瀏覽器與裝置')
  ].join('');
}
function wire() {
  $('workDate')?.addEventListener('change', e => { renderKpis(e.target.value); renderStatsList(e.target.value); renderDailyRows(e.target.value); });
  $('prevDay')?.addEventListener('click', () => { $('workDate').value = dateAdd($('workDate').value, -1); $('workDate').dispatchEvent(new Event('change')); });
  $('nextDay')?.addEventListener('click', () => { $('workDate').value = dateAdd($('workDate').value, 1); $('workDate').dispatchEvent(new Event('change')); });
  $('baseDate')?.addEventListener('change', () => renderTomorrow(false));
  $('generateTomorrow')?.addEventListener('click', () => renderTomorrow(true));
  $('customerSearch')?.addEventListener('input', renderCustomers);
  $('statusFilter')?.addEventListener('change', renderCustomers);
  $('paymentSearch')?.addEventListener('input', renderPayments);
  $('clearPaymentFilter')?.addEventListener('click', () => { $('paymentSearch').value = ''; renderPayments(); });
  $('auditSearch')?.addEventListener('input', renderAudit);
  $('auditRole')?.addEventListener('change', renderAudit);
  $('logoutBtn')?.addEventListener('click', logout);
  $('logoutBtnTop')?.addEventListener('click', logout);
  document.querySelectorAll('.login-demo').forEach(btn => btn.addEventListener('click', () => handleDemoLogin(btn)));
  document.addEventListener('click', e => {
    const btn = e.target.closest('.open-customer');
    if (btn) { e.preventDefault(); e.stopPropagation(); openCustomer(btn.dataset.id); return; }
    const row = e.target.closest('[data-open-id]');
    if (row) openCustomer(row.dataset.openId);
  });
}
function init() {
  if (!requireAuth()) return;
  if (page === 'login') { wire(); return; }
  renderSidebar();
  renderLoginSummary();
  applyRoleVisibility();
  wire();
  const iso = $('workDate')?.value || today;
  renderKpis(iso);
  renderStatsList(iso);
  renderDailyRows(iso);
  renderTomorrow(false);
  renderCustomers();
  renderPayments();
  renderAudit();
}
document.addEventListener('DOMContentLoaded', init);
