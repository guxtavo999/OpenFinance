(() => {
  const $ = (id) => document.getElementById(id);
  const els = {
    sync: $('sync-btn'),
    syncLabel: $('sync-label'),
    status: $('status'),
    accounts: $('accounts'),
    accountSelect: $('account-select'),
    monthSelect: $('month-select'),
    totalInvoices: $('total-invoices'),
    totalSpent: $('total-spent'),
    totalIncome: $('total-income'),
    totalBalance: $('total-balance'),
    kpiBalance: $('kpi-balance'),
    radarBody: $('radar-body'),
    radarTable: $('radar-table'),
    radarEmpty: $('radar-empty'),
    catTitle: $('cat-title'),
    search: $('search-input'),
    typeSelect: $('type-select'),
    sortSelect: $('sort-select'),
    clearFilters: $('clear-filters'),
    exportCsv: $('export-csv'),
    chartCanvas: $('cat-chart'),
    catList: $('cat-list'),
    catEmpty: $('cat-empty'),
    breakdownBody: document.querySelector('.breakdown-body'),
    body: $('tx-body'),
    foot: $('tx-foot'),
    footLabel: $('tx-foot-label'),
    footValue: $('tx-foot-value'),
    empty: $('tx-empty'),
    addBtn: $('add-btn'),
    txDialog: $('tx-dialog'),
    txForm: $('tx-form'),
    fAccount: $('f-account'),
    fDate: $('f-date'),
    fDesc: $('f-desc'),
    fCategory: $('f-category'),
    fAmount: $('f-amount'),
    fInstNum: $('f-inst-num'),
    fInstTotal: $('f-inst-total'),
    fError: $('f-error'),
    fCancel: $('f-cancel'),
    dupBanner: $('dup-banner'),
    dupCount: $('dup-count'),
    dupOpen: $('dup-open'),
    dupDialog: $('dup-dialog'),
    dupList: $('dup-list'),
    dupClose: $('dup-close'),
  };

  const TYPES = { BANK: 'Conta bancária', CREDIT: 'Cartão de crédito' };
  const ALL = '';
  // Slate-blue, sage, lavender, soft amber, terracotta, cyan + extras.
  const COLORS = ['#38BDF8', '#818CF8', '#34D399', '#FBBF24', '#FB7185', '#A78BFA', '#2DD4BF', '#F472B6', '#94A3B8', '#A3E635'];
  // Cor do avatar por instituição (só visual); fallback índigo.
  const BRANDS = [
    [/nubank|nu pagamentos/i, '#A855F7'],
    [/ita[uú]/i, '#F97316'],
    [/santander/i, '#EF4444'],
    [/mercado\s*pago/i, '#0EA5E9'],
    [/bradesco/i, '#F43F5E'],
    [/inter\b/i, '#FB923C'],
    [/c6/i, '#94A3B8'],
    [/banco do brasil|\bbb\b/i, '#FACC15'],
    [/caixa/i, '#3B82F6'],
  ];
  const brandColor = (name) => (BRANDS.find(([re]) => re.test(name || '')) || [null, '#6366F1'])[1];
  // Pagamento de fatura aparece na conta corrente; já foi contado como compra no cartão.
  const CATEGORIES = ['Alimentação', 'Transporte', 'Moradia', 'Assinaturas', 'Educação', 'Lazer', 'Saúde', 'Compras', 'Outros'];
  const NEW_CATEGORY = '__new__';
  const INVOICE_PAYMENT =/fatura|credit card payment|pagamento de cart|pagamento recebido|pagamento com saldo/i;

  let accounts = [];
  let transactions = [];
  let selectedAccount = ALL;
  let selectedMonth = ALL;
  let monthInitialized = false;
  let searchText = '';
  let selectedType = 'all';
  let selectedSort = 'recent';
  let chart = null;
  let duplicates = [];

  // Parcela só existe em cartão de crédito. Fonte oficial: installment_number/total_installments
  // (creditCardMetadata da Pluggy). Fallback, só se o total vier nulo: "X/Y" no fim da descrição.
  const INSTALLMENT = /\s*(\d{1,2})\/(\d{1,2})$/;
  const installmentOf = (t) => {
    if (t.account_type !== 'CREDIT') return null;
    if (t.total_installments != null) {
      const [cur, total] = [Number(t.installment_number), Number(t.total_installments)];
      return total > 1 && cur >= 1 && cur <= total ? { cur, total } : null;
    }
    const m = INSTALLMENT.exec(t.description || '');
    if (!m) return null;
    const [cur, total] = [Number(m[1]), Number(m[2])];
    return cur >= 1 && total >= 2 && cur <= total ? { cur, total } : null;
  };

  // Banco = item_id (conta corrente e cartão compartilham); sem item_id usa o id da conta.
  const accKey = (a) => a.item_id || a.id;
  const txKey = (t) => t.item_id || t.account_id;

  const addMonths = (key, n) => {
    const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + n, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const isInstallment = (t) => installmentOf(t) !== null;

  const baseName = (t) => (t.description || '').replace(INSTALLMENT, '').replace(/\s+/g, ' ').trim().toLowerCase();

  // Projeta em memória as parcelas restantes de compras parceladas no cartão (ex.: Santander só envia a
  // parcela da fatura atual). Parte da parcela mais recente de cada série; se ela for anterior ao mês
  // atual, usa o mês atual como base. Não duplica meses que o banco já lançou (ex.: Itaú).
  function projectInstallments(rows) {
    const real = new Map(); // conta|nome|mês -> valores já lançados
    const series = new Map();
    for (const t of rows) {
      const key = monthKey(t.date);
      const inst = installmentOf(t);
      if (t.account_type !== 'CREDIT' || !(t.amount > 0) || !inst || !key) continue;
      const slot = `${t.account_id}|${baseName(t)}|${key}`;
      real.set(slot, [...(real.get(slot) || []), t.amount]);
      const id = `${t.account_id}|${baseName(t)}|${inst.total}`;
      const prev = series.get(id);
      if (!prev || inst.cur > prev.inst.cur || (inst.cur === prev.inst.cur && t.date > prev.t.date)) {
        series.set(id, { t, inst, key });
      }
    }

    const projected = [];
    const nowKey = currentMonthKey();
    for (const { t, inst, key } of series.values()) {
      const anchor = key < nowKey ? nowKey : key;
      const day = Number(t.date.slice(8, 10)) || 1;
      for (let n = inst.cur + 1; n <= inst.total; n++) {
        const month = addMonths(anchor, n - inst.cur);
        const exists = (real.get(`${t.account_id}|${baseName(t)}|${month}`) || []).some(
          (v) => Math.abs(v - t.amount) <= 0.05
        );
        if (exists) continue;
        const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
        const copy = {
          ...t,
          date: `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`,
          installment_number: n,
          isProjected: true,
        };
        if (t.total_installments == null) copy.description = (t.description || '').replace(INSTALLMENT, ` ${n}/${inst.total}`);
        projected.push(copy);
      }
    }
    return [...rows, ...projected];
  }

  async function loadTransactions() {
    transactions = projectInstallments(await getJson('/api/transactions'));
  }

  const isIncome = (t) => t.account_type === 'BANK' && t.amount > 0;

  const TYPE_FILTERS = {
    all: () => true,
    income: isIncome,
    expense: (t) => t.account_type === 'BANK' && isExpense(t),
    credit: (t) => t.account_type === 'CREDIT' && t.amount > 0,
    installments: isInstallment,
  };

  const normalize = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  const money = (value, currency) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: currency || 'BRL' }).format(value ?? 0);

  // Mesmo texto de money(), mas com "R$" e centavos em spans suaves (só apresentação).
  function setMoney(node, value, currency) {
    const parts = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: currency || 'BRL' }).formatToParts(value ?? 0);
    node.replaceChildren(...parts.map((p) => {
      if (p.type === 'currency' || (p.type === 'literal' && p.value.trim() === '')) return el('span', 'money-cur', p.value);
      if (p.type === 'decimal' || p.type === 'fraction') return el('span', 'money-cents', p.value);
      return document.createTextNode(p.value);
    }));
  }

  // Datas chegam como YYYY-MM-DD; evita new Date() para não deslocar o dia por fuso.
  const formatDate = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
  };

  const monthKey = (iso) => (/^\d{4}-\d{2}/.test(iso || '') ? iso.slice(0, 7) : null);
  const monthLabel = (key) => `${key.slice(5)}/${key.slice(0, 4)}`;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // Regra de despesa: cartão = valor positivo; conta corrente = valor negativo (sem pagar fatura).
  const isExpense = (t) => {
    if (t.account_type === 'CREDIT') return t.amount > 0;
    if (t.account_type === 'BANK') {
      return t.amount < 0 && !INVOICE_PAYMENT.test(`${t.description || ''} ${t.category || ''}`);
    }
    return false;
  };

  // Estorno/crédito no cartão (valor negativo que não é pagamento de fatura): abate do gasto.
  const isRefund = (t) =>
    t.account_type === 'CREDIT' && t.amount < 0 && !INVOICE_PAYMENT.test(`${t.description || ''} ${t.category || ''}`);

  // Contribuição da transação ao gasto: +valor na compra, -valor no estorno, 0 no resto.
  const spendAmount = (t) => (isExpense(t) ? Math.abs(t.amount) : isRefund(t) ? -Math.abs(t.amount) : 0);

  const isSpendingDisplay =(t) =>
    (t.account_type === 'CREDIT' && t.amount > 0) || (t.account_type !== 'CREDIT' && t.amount < 0);

  async function getJson(url, options) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `Erro ${res.status} ao acessar ${url}`);
    return data;
  }

  function showStatus(message, isError = false) {
    els.status.textContent = message;
    els.status.classList.toggle('is-error', isError);
    els.status.hidden = !message;
  }

  // Escopo dos KPIs: apenas período e conta (sem busca/tipo).
  const inScope = () =>
    transactions.filter(
      (t) =>
        (selectedAccount === ALL || txKey(t) === selectedAccount) &&
        (selectedMonth === ALL || monthKey(t.date) === selectedMonth)
    );

  const filtered = () => {
    const query = normalize(searchText.trim());
    const matchType = TYPE_FILTERS[selectedType];
    const rows = inScope().filter(
      (t) =>
        matchType(t) &&
        (!query || normalize(`${t.description || ''} ${t.category || ''}`).includes(query))
    );
    const byDate = (a, b) => (b.date || '').localeCompare(a.date || '');
    if (selectedSort === 'high') rows.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || byDate(a, b));
    else if (selectedSort === 'low') rows.sort((a, b) => Math.abs(a.amount) - Math.abs(b.amount) || byDate(a, b));
    else rows.sort(byDate);
    return rows;
  };

  const isBank = (a) => a.type === 'BANK';

  const defaultCurrency =() => accounts[0]?.currency_code || 'BRL';

  function renderAccounts() {
    els.accounts.replaceChildren();
    els.accountSelect.replaceChildren();

    const all = el('option', '', 'Todas as contas');
    all.value = ALL;
    els.accountSelect.append(all);

    // Um grupo por banco (item_id); rótulo = nome da conta BANK, ou do cartão se não houver.
    const labels = new Map();
    for (const acc of accounts) {
      if (isBank(acc) || !labels.has(accKey(acc))) labels.set(accKey(acc), acc.name || acc.id);
    }
    for (const [key, label] of labels) {
      const opt = el('option', '', label);
      opt.value = key;
      els.accountSelect.append(opt);
    }

    for (const acc of accounts.filter(isBank)) {
      const card = el('button', 'account');
      card.type = 'button';
      card.dataset.id = accKey(acc);

      const head = el('span', 'account-head');
      head.append(
        el('span', 'account-name', acc.name || 'Conta sem nome'),
        el('span', 'account-type', TYPES[acc.type] || acc.type || 'Outro tipo')
      );

      const balance = el('span', 'account-balance');
      setMoney(balance, acc.balance, acc.currency_code);
      if (acc.balance < 0) balance.classList.add('is-negative');

      const initials = (acc.name || '?').trim().slice(0, 2).toUpperCase();
      const icon = el('span', 'account-icon', initials);
      icon.style.setProperty('--brand', brandColor(acc.name));
      card.append(icon, head, balance);
      // Clicar no card selecionado volta para "Todas as contas".
      card.addEventListener('click', () => setAccount(selectedAccount === accKey(acc) ? ALL : accKey(acc)));
      els.accounts.append(card);
    }
    syncAccountControls();
  }

  function syncAccountControls() {
    els.accountSelect.value = selectedAccount;
    for (const card of els.accounts.children) {
      card.setAttribute('aria-pressed', String(card.dataset.id === selectedAccount));
    }
  }

  const currentMonthKey = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  };

  function renderMonths() {
    const currentMonth = currentMonthKey();
    // Apenas mês atual e futuros, em ordem crescente; o mês atual sempre existe para ser o padrão.
    const keys = [...new Set([currentMonth, ...transactions.map((t) => monthKey(t.date)).filter(Boolean)])]
      .filter((k) => k >= currentMonth)
      .sort();
    if (!monthInitialized) {
      selectedMonth = currentMonth;
      monthInitialized = true;
    } else if (selectedMonth !== ALL && !keys.includes(selectedMonth)) {
      selectedMonth = currentMonth;
    }

    els.monthSelect.replaceChildren();
    const all = el('option', '', 'Todos os meses');
    all.value = ALL;
    els.monthSelect.append(all);
    for (const key of keys) {
      const opt = el('option', '', monthLabel(key));
      opt.value = key;
      els.monthSelect.append(opt);
    }
    els.monthSelect.value = selectedMonth;
  }

  function renderSummary() {
    const rows = inScope();
    const cur = defaultCurrency();
    const bankBalance = accounts
      .filter((a) => isBank(a) && (selectedAccount === ALL || accKey(a) === selectedAccount))
      .reduce((sum, a) => sum + (a.balance ?? 0), 0);
    const spent = rows.reduce((sum, t) => sum + spendAmount(t), 0);
    const income = rows.filter(isIncome).reduce((sum, t) => sum + t.amount, 0);
    const balance = income - spent;
    setMoney(els.kpiBalance, bankBalance, cur);
    els.kpiBalance.classList.toggle('neg', bankBalance < 0);
    setMoney(els.totalSpent, spent, cur);
    setMoney(els.totalIncome, income, cur);
    setMoney(els.totalBalance, balance, cur);
    els.totalBalance.classList.toggle('pos', balance > 0);
    els.totalBalance.classList.toggle('neg', balance < 0);
  }

  // Parcelas de cartão em meses posteriores ao selecionado ("Todos" usa o mês atual).
  function renderRadar() {
    const cur = defaultCurrency();
    const invoices = accounts
      .filter((a) => a.type === 'CREDIT')
      .reduce((sum, a) => sum + (a.balance ?? 0), 0);
    els.totalInvoices.textContent = money(invoices, cur);

    const base = selectedMonth === ALL ? currentMonthKey() : selectedMonth;
    const totals = new Map();
    const add = (key, value) => totals.set(key, (totals.get(key) ?? 0) + value);
    const series = new Map(); // compra parcelada -> parcela mais recente conhecida

    for (const t of transactions) {
      const key = monthKey(t.date);
      const inst = installmentOf(t);
      if (t.isProjected || t.account_type !== 'CREDIT' || !(t.amount > 0) || !inst || !key) continue;
      if (selectedAccount !== ALL && txKey(t) !== selectedAccount) continue;

      if (key > base) add(key, t.amount); // parcela já lançada em mês futuro

      const name = (t.description || '').replace(INSTALLMENT, '').replace(/\s+/g, ' ').trim().toLowerCase();
      const id = `${t.account_id}|${name}|${inst.total}`;
      const prev = series.get(id);
      if (!prev || inst.cur > prev.inst.cur) series.set(id, { t, inst, key });
    }

    // Projeta as parcelas restantes (cur+1..total) a partir da mais recente.
    for (const { t, inst, key } of series.values()) {
      for (let n = inst.cur + 1; n <= inst.total; n++) {
        const month = addMonths(key, n - inst.cur);
        if (month > base) add(month, t.amount);
      }
    }

    els.radarBody.replaceChildren();
    let grand = 0;
    const peak = Math.max(...totals.values(), 0);
    for (const [key, value] of [...totals].sort((a, b) => a[0].localeCompare(b[0]))) {
      grand += value;
      const tr = el('tr');
      const bar = el('span', 'radar-bar');
      const fill = el('span');
      fill.style.width = `${peak ? Math.max((value / peak) * 100, 2) : 0}%`;
      bar.append(fill);
      const barCell = el('td', 'radar-bar-cell');
      barCell.append(bar);
      tr.append(el('td', '', monthLabel(key)), barCell, el('td', 'num', money(value, cur)));
      els.radarBody.append(tr);
    }
    if (totals.size) {
      const tr = el('tr', 'radar-total');
      const label = el('td', '', 'Total comprometido');
      label.colSpan = 2;
      tr.append(label, el('td', 'num', money(grand, cur)));
      els.radarBody.append(tr);
    }
    els.radarTable.hidden = !totals.size;
    els.radarEmpty.hidden = totals.size > 0;
  }

  function renderCategories(rows) {
    const showIncome = selectedType === 'income';
    els.catTitle.textContent = showIncome ? 'Entradas por categoria' : 'Gastos por categoria';
    els.catEmpty.textContent = showIncome
      ? 'Nenhuma entrada no período selecionado.'
      : 'Nenhum gasto no período selecionado.';
    const totals = new Map();
    for (const t of rows) {
      const value = showIncome ? (isIncome(t) ? Math.abs(t.amount) : 0) : spendAmount(t);
      if (!value) continue;
      const cat = t.category || (showIncome && t.description) || 'Sem categoria';
      totals.set(cat, (totals.get(cat) ?? 0) + value);
    }
    const entries = [...totals.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const sum = entries.reduce((s, [, v]) => s + v, 0);

    els.catList.replaceChildren();
    els.breakdownBody.hidden = !entries.length;
    els.catEmpty.hidden = entries.length > 0;

    if (!entries.length) {
      if (chart) { chart.destroy(); chart = null; }
      return;
    }

    const colorOf = (i) => COLORS[i % COLORS.length];
    entries.forEach(([cat, value], i) => {
      const pct = (value / sum) * 100;
      const li = el('li');
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.title = 'Mostrar/ocultar no gráfico';
      const swatch = el('span', 'cat-swatch');
      swatch.style.background = colorOf(i);
      const bar = el('span', 'cat-bar');
      const fill = el('span');
      fill.style.width = `${pct}%`;
      fill.style.background = colorOf(i);
      bar.append(fill);
      li.append(
        swatch,
        el('span', 'cat-name', cat),
        el('span', 'cat-value', money(value, defaultCurrency())),
        bar,
        el('span', 'cat-pct', `${pct.toFixed(0)}%`)
      );
      // Legenda interativa: alterna o segmento correspondente no gráfico (só visual).
      const toggle = () => {
        if (!chart) return;
        chart.toggleDataVisibility(i);
        chart.update();
        li.classList.toggle('is-off', !chart.getDataVisibility(i));
      };
      li.addEventListener('click', toggle);
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
      });
      els.catList.append(li);
    });

    const data = {
      labels: entries.map(([c]) => c),
      datasets: [{
        data: entries.map(([, v]) => v),
        backgroundColor: entries.map((_, i) => colorOf(i)),
        borderColor: 'transparent',
        borderWidth: 3,
        borderRadius: 6,
        hoverOffset: 4,
      }],
    };

    if (chart) {
      chart.data = data;
      chart.update();
    } else if (window.Chart) {
      chart = new Chart(els.chartCanvas, {
        type: 'doughnut',
        data,
        options: {
          maintainAspectRatio: false,
          cutout: '72%',
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(15, 23, 42, 0.96)',
              borderColor: 'rgba(255, 255, 255, 0.1)',
              borderWidth: 1,
              titleColor: '#F1F5F9',
              bodyColor: '#94A3B8',
              padding: 10,
              cornerRadius: 10,
              displayColors: true,
              boxPadding: 4,
              callbacks: { label: (ctx) => ` ${ctx.label}: ${money(ctx.parsed, defaultCurrency())}` },
            },
          },
        },
      });
    }
  }

  // Total da lista exibida: só gastos, ou saldo líquido (entradas − gastos) se houver entradas.
  function renderFooter(rows) {
    els.foot.hidden = !rows.length;
    if (!rows.length) return;
    const spent = rows.reduce((sum, t) => sum + spendAmount(t), 0);
    const income = rows.filter(isIncome).reduce((sum, t) => sum + t.amount, 0);
    const hasIncome = rows.some(isIncome);
    const value = hasIncome ? income - spent : spent;
    els.footLabel.textContent = hasIncome ? 'Saldo líquido' : 'Total filtrado (gastos)';
    els.footValue.textContent = money(value, defaultCurrency());
    els.footValue.classList.toggle('pos', hasIncome && value > 0);
    els.footValue.classList.toggle('neg', !hasIncome || value < 0);
  }

  function renderTransactions(rows) {
    renderFooter(rows);
    els.body.replaceChildren();
    els.empty.hidden = rows.length > 0;
    if (!rows.length) {
      els.empty.textContent = transactions.length
        ? 'Nenhuma transação para os filtros selecionados.'
        : 'Nenhuma transação ainda. Use Sincronizar Agora para buscar as mais recentes.';
      return;
    }
    for (const t of rows) {
      const tr = el('tr');
      const amount = el('td', `num ${isSpendingDisplay(t) ? 'neg' : 'pos'}`, money(t.amount, t.currency_code));
      const account = el('td');
      account.append(el('span', 'badge', t.account_name || 'Conta'));
      const desc = el('td', '', t.description || '—');
      const inst = installmentOf(t);
      if (inst) desc.append(el('span', 'badge badge-installment', `Parcela ${inst.cur}/${inst.total}`));
      if (t.isProjected) desc.append(el('span', 'badge badge-projected', 'Prevista'));
      if (t.is_manual) desc.append(el('span', 'badge badge-manual', 'Manual'));
      if (!t.isProjected) {
        const del = el('button', 'tx-delete', '×');
        del.type = 'button';
        del.title = 'Remover transação';
        del.setAttribute('aria-label', 'Remover transação');
        del.addEventListener('click', () => hideTransaction(t));
        desc.append(del);
      }
      tr.append(
        el('td', 'date', formatDate(t.date)),
        desc,
        account,
        categoryCell(t),
        amount
      );
      els.body.append(tr);
    }
  }

  function categoryCell(t) {
    const td = el('td', 'category');
    const btn = el('button', 'category-btn', t.category || 'Sem categoria');
    btn.insertAdjacentHTML(
      'beforeend',
      '<svg viewBox="0 0 24 24" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>'
    );
    btn.type = 'button';
    btn.title = 'Clique para editar a categoria';
    btn.addEventListener('click', () => editCategory(td, t));
    td.append(btn);
    return td;
  }

  // Troca o texto por um seletor (lista em português + categorias já usadas + "Nova…").
  function editCategory(td, t) {
    const current = t.category || '';
    const used = [...new Set(transactions.map((x) => x.category).filter(Boolean))];
    const options = [...new Set([...CATEGORIES, ...used.sort((a, b) => a.localeCompare(b))])];

    const select = el('select', 'category-edit');
    select.setAttribute('aria-label', 'Categoria');
    for (const name of options) {
      const opt = el('option', '', name);
      opt.value = name;
      select.append(opt);
    }
    const custom = el('option', '', 'Nova categoria…');
    custom.value = NEW_CATEGORY;
    select.append(custom);
    select.value = options.includes(current) ? current : options[0];
    if (!current) select.selectedIndex = -1;

    let done = false;
    let switching = false;
    const finish = (category) => {
      if (done) return;
      done = true;
      if (category && category !== current) saveCategory(t, category);
      else render();
    };

    select.addEventListener('change', () => {
      if (select.value !== NEW_CATEGORY) return finish(select.value);
      const input = el('input', 'category-edit');
      input.type = 'text';
      input.maxLength = 60;
      input.placeholder = 'Nome da categoria';
      input.setAttribute('aria-label', 'Nova categoria');
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') finish(input.value.trim());
        else if (e.key === 'Escape') finish('');
      });
      input.addEventListener('blur', () => finish(input.value.trim()));
      switching = true; // remover o select dispara blur; não cancelar a edição
      select.replaceWith(input);
      input.focus();
    });
    select.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(''); });
    select.addEventListener('blur', () => { if (!switching) finish(''); });

    td.replaceChildren(select);
    select.focus();
  }

  // O servidor aplica a mesma categoria às transações com a mesma descrição base (ex.: demais parcelas).
  async function saveCategory(t, category) {
    try {
      const result = await getJson(`/api/transactions/${encodeURIComponent(t.id)}/category`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category }),
      });
      await loadTransactions();
      showStatus(`Categoria "${category}" aplicada a ${result.updated} transação(ões).`);
    } catch (err) {
      showStatus(`Não foi possível salvar a categoria: ${err.message}`, true);
    }
    render();
  }

  const todayLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  function openTxDialog() {
    els.fAccount.replaceChildren();
    for (const acc of accounts.filter((a) => a.type === 'BANK' || a.type === 'CREDIT')) {
      const opt = el('option', '', `${acc.name || acc.id} — ${TYPES[acc.type] || acc.type || 'Outro tipo'}`);
      opt.value = acc.id;
      els.fAccount.append(opt);
    }
    const used = [...new Set(transactions.map((x) => x.category).filter(Boolean))];
    els.fCategory.replaceChildren();
    for (const name of new Set([...CATEGORIES, ...used.sort((a, b) => a.localeCompare(b))])) {
      const opt = el('option', '', name);
      opt.value = name;
      els.fCategory.append(opt);
    }
    els.txForm.reset();
    els.fDate.value = todayLocal();
    els.fError.hidden = true;
    els.txDialog.showModal();
  }

  async function submitTx(event) {
    event.preventDefault();
    const account = accounts.find((a) => a.id === els.fAccount.value);
    const value = Number(String(els.fAmount.value).replace(',', '.'));
    const num = els.fInstNum.value === '' ? null : Number(els.fInstNum.value);
    const total = els.fInstTotal.value === '' ? null : Number(els.fInstTotal.value);
    // "1 de 1" (ou vazio) = compra à vista, sem parcela.
    const single = (num === null && total === null) || (num === 1 && total === 1);
    const submit = els.txForm.querySelector('[type="submit"]');
    submit.disabled = true; // evita lançamento duplicado em clique duplo
    try {
      await getJson('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account_id: els.fAccount.value,
          date: els.fDate.value,
          description: els.fDesc.value,
          category: els.fCategory.value,
          amount: account?.type === 'CREDIT' ? Math.abs(value) : -Math.abs(value),
          installment_number: single ? null : num,
          total_installments: single ? null : total,
        }),
      });
      els.txDialog.close();
      await loadData();
      showStatus('Transação lançada.');
    } catch (err) {
      els.fError.textContent = err.message;
      els.fError.hidden = false;
    } finally {
      submit.disabled = false;
    }
  }

  async function hideTransaction(t) {
    if (!confirm('Remover esta transação da visualização?')) return;
    try {
      await getJson(`/api/transactions/${encodeURIComponent(t.id)}/hide`, { method: 'PATCH' });
      await loadData();
      showStatus('Transação removida da visualização.');
    } catch (err) {
      showStatus(`Não foi possível remover: ${err.message}`, true);
    }
  }

  async function loadDuplicates() {
    try {
      duplicates = await getJson('/api/duplicates');
    } catch {
      duplicates = [];
    }
    els.dupBanner.hidden = !duplicates.length;
    els.dupCount.textContent = `${duplicates.length} possível(is) duplicata(s) entre lançamentos manuais e o banco.`;
    if (!duplicates.length && els.dupDialog.open) els.dupDialog.close();
    renderDuplicates();
  }

  function dupSide(title, t) {
    const side = el('div', 'dup-side');
    side.append(
      el('strong', '', title),
      el('span', '', formatDate(t.date)),
      el('span', '', t.description || '—'),
      el('span', '', t.account_name || ''),
      el('span', '', money(t.amount, t.currency_code))
    );
    return side;
  }

  function renderDuplicates() {
    els.dupList.replaceChildren();
    for (const { manual, real } of duplicates) {
      const li = el('li', 'dup-pair');
      const sides = el('div', 'dup-sides');
      sides.append(dupSide('Lançamento manual', manual), dupSide('Banco', real));

      const remove = el('button', 'btn btn-small btn-solid', 'Remover a manual');
      remove.type = 'button';
      remove.addEventListener('click', () => resolveDuplicate(`/api/transactions/${encodeURIComponent(manual.id)}`, 'DELETE'));
      const keep = el('button', 'btn btn-small', 'Manter as duas');
      keep.type = 'button';
      keep.addEventListener('click', () => resolveDuplicate(`/api/duplicates/${encodeURIComponent(manual.id)}/dismiss`, 'POST'));

      const actions = el('div', 'dialog-actions');
      actions.append(keep, remove);
      li.append(sides, actions);
      els.dupList.append(li);
    }
  }

  async function resolveDuplicate(url, method) {
    try {
      await getJson(url, { method });
      await loadData();
    } catch (err) {
      showStatus(`Não foi possível concluir: ${err.message}`, true);
    }
  }

  // CSV pt-BR/Excel: separador ";", decimal ",", BOM UTF-8; mesmas linhas da tabela.
  function csvText(value) {
    let s = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // evita execução de fórmula no Excel
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportCsv() {
    const rows = filtered();
    if (!rows.length) return showStatus('Não há transações para exportar com os filtros atuais.', true);
    const lines = [['Data', 'Descrição', 'Conta', 'Categoria', 'Valor'].join(';')];
    for (const t of rows) {
      lines.push([
        formatDate(t.date),
        csvText(t.isProjected ? `${t.description || ''} (prevista)` : t.description),
        csvText(t.account_name),
        csvText(t.category || 'Sem categoria'),
        String(t.amount ?? 0).replace('.', ','),
      ].join(';'));
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = `transacoes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    showStatus(`${rows.length} transações exportadas.`);
  }

  function render() {
    const rows = filtered();
    renderSummary();
    renderRadar();
    renderCategories(rows);
    renderTransactions(rows);
  }

  function setAccount(id) {
    selectedAccount = id;
    syncAccountControls();
    render();
  }

  async function loadData() {
    try {
      [accounts] = await Promise.all([getJson('/api/accounts'), loadTransactions()]);
    } catch (err) {
      showStatus(`Não foi possível carregar os dados: ${err.message}`, true);
      return;
    }
    if (selectedAccount !== ALL && !accounts.some((a) => accKey(a) === selectedAccount)) selectedAccount = ALL;
    renderAccounts();
    renderMonths();
    render();
    await loadDuplicates();
  }

  async function sync() {
    els.sync.disabled = true;
    els.sync.classList.add('is-loading');
    els.syncLabel.textContent = 'Sincronizando…';
    showStatus('');
    try {
      const result = await getJson('/api/sync', { method: 'POST' });
      await loadData();
      showStatus(`Sincronizado: ${result.accounts} contas e ${result.transactions} transações.`);
    } catch (err) {
      showStatus(`Falha ao sincronizar: ${err.message}`, true);
    } finally {
      els.sync.disabled = false;
      els.sync.classList.remove('is-loading');
      els.syncLabel.textContent = 'Sincronizar Agora';
    }
  }

  if (window.Chart) {
    Chart.defaults.color = '#94A3B8';
    Chart.defaults.font.family = '"Inter", system-ui, sans-serif';
  }

  els.sync.addEventListener('click', sync);
  els.addBtn.addEventListener('click', openTxDialog);
  els.txForm.addEventListener('submit', submitTx);
  els.fCancel.addEventListener('click', () => els.txDialog.close());
  els.dupOpen.addEventListener('click', () => els.dupDialog.showModal());
  els.dupClose.addEventListener('click', () => els.dupDialog.close());
  els.accountSelect.addEventListener('change', () => setAccount(els.accountSelect.value));
  els.monthSelect.addEventListener('change', () => {
    selectedMonth = els.monthSelect.value;
    render();
  });
  els.search.addEventListener('input', () => {
    searchText = els.search.value;
    render();
  });
  els.typeSelect.addEventListener('change', () => {
    selectedType = els.typeSelect.value;
    render();
  });
  els.sortSelect.addEventListener('change', () => {
    selectedSort = els.sortSelect.value;
    render();
  });
  els.exportCsv.addEventListener('click', exportCsv);
  els.clearFilters.addEventListener('click', () => {
    searchText = '';
    selectedType = 'all';
    selectedSort = 'recent';
    selectedAccount = ALL;
    selectedMonth = ALL;
    els.search.value = '';
    els.typeSelect.value = 'all';
    els.sortSelect.value = 'recent';
    selectedMonth = currentMonthKey();
    renderMonths();
    syncAccountControls();
    render();
  });
  loadData();
})();
