// Public part of the site
const state = {
  data: { settings: {}, games: [] },
  tab: 'games',
  year: 'all',
  tags: new Set(),
  status: '',
  rec: '',          // '' | 'yes' | 'no'
  q: '',
  view: localStorage.getItem('view') || 'cards',
};

const $ = s => document.querySelector(s);

async function init() {
  // data.json is served by the local server; on the host it is a plain file next to the site
  const res = await fetch('data.json', { cache: 'no-cache' });
  state.data = await res.json();
  const s = state.data.settings || {};
  applyTheme(s.theme);
  if (s.siteTitle) { $('#siteTitle').textContent = s.siteTitle; document.title = s.siteTitle; }
  $('#siteSubtitle').textContent = s.subtitle || '';
  $('#aboutText').textContent = s.about || 'Здесь пока пусто — заполни раздел «О проекте» в админке.';
  const last = state.data.games.reduce((m, g) => (g.updatedAt > m ? g.updatedAt : m), s.updatedAt || '');
  if (last) $('#updated').textContent = 'Обновлено ' + new Date(last).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

  // year from the URL: /#2024
  const h = location.hash.slice(1);
  if (/^\d{4}$/.test(h)) state.year = +h;
  const tabParam = new URLSearchParams(location.search).get('tab');

  renderHero();
  renderAll();

  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('#q').addEventListener('input', e => {
    state.q = e.target.value;
    if (state.tab !== 'games') setTab('games'); else renderGames();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); $('#q').focus(); }
  });

  if (TABS.includes(tabParam)) setTab(tabParam);
  if (tabParam !== null) {
    const p = new URLSearchParams(location.search); p.delete('tab');
    const qs = p.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (location.hash.length > 1 ? location.hash : ''));
  } else if (!location.hash && location.href.endsWith('#')) {
    // bare '#' (location.hash is then '', not '#') — remove it from the URL
    history.replaceState(null, '', location.pathname + location.search);
  }
}

const TABS = ['games', 'choose', 'stats', 'about'];

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  TABS.forEach(t => $('#view-' + t).classList.toggle('hidden', t !== tab));
  if (tab === 'stats') renderStats();
  if (tab === 'games') renderGames();
  if (tab === 'choose' && typeof renderChoose === 'function') renderChoose();
}

const games = () => state.data.games;
const hasRec = g => g.links && g.links.length > 0;

function renderHero() {
  const all = games();
  const years = new Set(all.map(g => g.year));
  const rec = all.filter(hasRec).length;
  $('#heroStats').innerHTML = `
    <div class="hero-stat"><b>${all.length}</b><span>игр всего</span></div>
    <div class="hero-stat"><b>${years.size}</b><span>${plural(years.size, 'год', 'года', 'лет')}</span></div>
    <div class="hero-stat"><b>${rec}</b><span>с записями</span></div>`;
}

function renderAll() { renderGames(); }

// ---------- filtering ----------
function filtered({ ignoreYear = false } = {}) {
  const q = normalize(state.q.trim());
  return games().filter(g => {
    if (!ignoreYear && state.year !== 'all' && g.year !== state.year) return false;
    if (state.status && g.status !== state.status) return false;
    if (state.rec === 'yes' && !hasRec(g)) return false;
    if (state.rec === 'no' && hasRec(g)) return false;
    for (const t of state.tags) if (!g.tags.includes(t)) return false;
    if (q && !normalize(g.title + ' ' + (g.altTitles || '')).includes(q)) return false;
    return true;
  });
}

// ---------- games ----------
function renderGames() {
  renderYears();
  renderFilters();
  const list = filtered();
  const total = games().filter(g => state.year === 'all' || g.year === state.year).length;
  $('#resultInfo').textContent = list.length === total ? '' : `Найдено: ${list.length} из ${total}`;

  if (!list.length) {
    $('#list').innerHTML = `<div class="empty"><b>Ничего не нашлось</b>Попробуй изменить поиск или фильтры</div>`;
    return;
  }

  // grouping: year → month
  const byYear = new Map();
  for (const g of list) {
    if (!byYear.has(g.year)) byYear.set(g.year, []);
    byYear.get(g.year).push(g);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);
  // game number within the year (chronological, across all games of the year, as in the table)
  const numbers = numberingByYear();

  let html = '';
  for (const y of years) {
    const yg = byYear.get(y).sort(chrono);
    const yearTotal = games().filter(g => g.year === y).length;
    html += `<div class="year-section"><h2 class="year-title">${y} <small>${yg.length === yearTotal ? '' : yg.length + ' из '}${yearTotal} ${plural(yearTotal, 'игра', 'игры', 'игр')}</small></h2>`;
    if (state.view === 'list') {
      html += tableHtml(yg, numbers);
    } else {
      html += `<div class="grid">${yg.map(cardHtml).join('')}</div>`;
    }
    html += `</div>`;
  }
  $('#list').innerHTML = html;
  $('#list').querySelectorAll('[data-id]').forEach(el =>
    el.addEventListener('click', e => { if (!e.target.closest('a')) openGame(el.dataset.id); }));
}

const chrono = (a, b) => ((a.month || 13) - (b.month || 13)) || a.title.localeCompare(b.title, 'ru');

const calIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';

function numberingByYear() {
  const map = new Map();
  const byYear = {};
  for (const g of games()) (byYear[g.year] ||= []).push(g);
  for (const y in byYear) byYear[y].sort(chrono).forEach((g, i) => map.set(g.id, i + 1));
  return map;
}

function cardHtml(g) {
  return `
    <article class="card" data-id="${esc(g.id)}">
      <div class="cover" style="${coverStyle(g)}">
        ${coverHtml(g)}
        <div class="badges">
          <span class="status ${esc(g.status)}">${STATUS[g.status] || ''}</span>
          <span class="rec ${hasRec(g) ? 'yes' : 'no'}">${hasRec(g) ? '▶ ' + g.links.length : 'нет записи'}</span>
        </div>
      </div>
      <div class="card-body">
        <h3 class="card-title">${esc(g.title)}</h3>
        <div class="card-period">${calIcon}${esc(periodText(g))}</div>
        <div class="card-meta">
          ${g.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}
          ${g.rating != null ? `<span class="stars" title="Оценка">★ ${g.rating}/10</span>` : ''}
        </div>
      </div>
    </article>`;
}

function tableHtml(list, numbers) {
  return `<table class="table games-table"><thead><tr>
      <th>№</th><th>Когда</th><th>Игра</th><th>Теги</th><th>Статус</th><th>Записи</th>
    </tr></thead><tbody>
    ${list.map(g => `<tr data-id="${esc(g.id)}">
      <td class="num">${numbers.get(g.id)}</td>
      <td class="c-when" style="white-space:nowrap">${esc(periodText(g))}</td>
      <td class="c-title"><b>${esc(g.title)}</b></td>
      <td class="c-tags">${g.tags.map(t => `<span class="tag">${esc(t)}</span>`).join(' ')}</td>
      <td class="c-status"><span class="status ${esc(g.status)}">${STATUS[g.status] || ''}</span></td>
      <td class="links">${hasRec(g)
        ? g.links.map(l => `<a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.label || linkSource(l.url).name)}</a>`).join('')
        : '<span class="rec no">нет записи</span>'}</td>
    </tr>`).join('')}
    </tbody></table>`;
}

function renderYears() {
  const counts = {};
  for (const g of filtered({ ignoreYear: true })) counts[g.year] = (counts[g.year] || 0) + 1;
  const years = [...new Set(games().map(g => g.year))].sort((a, b) => b - a);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  $('#years').innerHTML =
    `<button class="year-btn ${state.year === 'all' ? 'active' : ''}" data-y="all">Все <small>${total}</small></button>` +
    years.map(y => `<button class="year-btn ${state.year === y ? 'active' : ''}" data-y="${y}">${y} <small>${counts[y] || 0}</small></button>`).join('');
  $('#years').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    state.year = b.dataset.y === 'all' ? 'all' : +b.dataset.y;
    history.replaceState(null, '', state.year === 'all' ? location.pathname : '#' + state.year);
    renderGames();
  }));
}

function renderFilters() {
  const tagCount = {};
  for (const g of games()) for (const t of g.tags) tagCount[t] = (tagCount[t] || 0) + 1;
  const tags = Object.keys(tagCount).sort((a, b) => tagCount[b] - tagCount[a]);
  const chip = (attr, val, label, active) => `<button class="chip ${active ? 'active' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
  $('#filters').innerHTML = `
    ${tags.length ? `<span class="label">Теги:</span>
    ${tags.map(t => chip('tag', t, t, state.tags.has(t))).join('')}
    <span class="sep"></span>` : ''}
    ${Object.entries(STATUS).map(([k, v]) => chip('status', k, v, state.status === k)).join('')}
    <span class="sep"></span>
    ${chip('rec', 'yes', 'Есть запись', state.rec === 'yes')}
    ${chip('rec', 'no', 'Нет записи', state.rec === 'no')}
    <div class="view-toggle">
      <button data-view="cards" class="${state.view === 'cards' ? 'active' : ''}" title="Карточки">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>
      </button>
      <button data-view="list" class="${state.view === 'list' ? 'active' : ''}" title="Таблица">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="4" width="18" height="3" rx="1.5"/><rect x="3" y="10.5" width="18" height="3" rx="1.5"/><rect x="3" y="17" width="18" height="3" rx="1.5"/></svg>
      </button>
    </div>`;
  const f = $('#filters');
  f.querySelectorAll('[data-tag]').forEach(b => b.addEventListener('click', () => {
    const t = b.dataset.tag; state.tags.has(t) ? state.tags.delete(t) : state.tags.add(t); renderGames();
  }));
  f.querySelectorAll('[data-status]').forEach(b => b.addEventListener('click', () => {
    state.status = state.status === b.dataset.status ? '' : b.dataset.status; renderGames();
  }));
  f.querySelectorAll('[data-rec]').forEach(b => b.addEventListener('click', () => {
    state.rec = state.rec === b.dataset.rec ? '' : b.dataset.rec; renderGames();
  }));
  f.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
    state.view = b.dataset.view; localStorage.setItem('view', state.view); renderGames();
  }));
}

// ---------- game card ----------
function openGame(id) {
  const g = games().find(x => x.id === id);
  if (!g) return;
  const when = periodText(g);
  $('#modalRoot').innerHTML = `
    <div class="modal-bg">
      <div class="modal" role="dialog" aria-modal="true">
        <div class="cover" style="${coverStyle(g)}">${coverHtml(g)}
          <button class="close-x" aria-label="Закрыть">✕</button></div>
        <div class="modal-body">
          <h2>${esc(g.title)}</h2>
          ${g.altTitles ? `<p class="alt">${esc(g.altTitles)}</p>` : ''}
          <div class="row">
            <span class="tag" style="background:rgba(79,216,232,.12);color:var(--cyan)">${esc(when)}</span>
            <span class="status ${esc(g.status)}" style="background:var(--bg-2)">${STATUS[g.status] || ''}</span>
            ${g.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}
            ${g.rating != null ? `<span class="stars">★ ${g.rating} / 10</span>` : ''}
          </div>
          ${g.notes ? `<p class="notes">${esc(g.notes)}</p>` : ''}
          <h3>Записи прохождения</h3>
          ${hasRec(g) ? `<div class="link-list">${g.links.map(l => {
            const src = linkSource(l.url, l.label);
            const url = safeUrl(l.url);
            return `<a class="link-btn" href="${esc(url)}" target="_blank" rel="noopener">
              <span class="src ${src.cls}">${esc(src.name)}</span>
              <span>${esc(l.label || 'Смотреть')}</span>
              <span class="url">${esc(url.replace(/^https?:\/\//, ''))}</span></a>`;
          }).join('')}</div>` : `<div class="no-rec">Записи этого прохождения нет.</div>`}
        </div>
      </div>
    </div>`;
  const bg = $('#modalRoot .modal-bg');
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('.close-x')) closeModal(); });
}
function closeModal() { $('#modalRoot').innerHTML = ''; }

// ---------- stats ----------
function renderStats() {
  const all = games();
  const years = [...new Set(all.map(g => g.year))].sort((a, b) => a - b);
  const byYear = years.map(y => ({ y, list: all.filter(g => g.year === y) }));
  const max = Math.max(1, ...byYear.map(x => x.list.length));
  const rec = all.filter(hasRec).length;
  const done = all.filter(g => g.status === 'completed').length;
  const best = byYear.reduce((a, b) => (b.list.length > (a?.list.length || 0) ? b : a), null);
  const tagCount = {};
  for (const g of all) for (const t of g.tags) tagCount[t] = (tagCount[t] || 0) + 1;
  const tagEntries = Object.entries(tagCount).sort((a, b) => b[1] - a[1]);
  const tagMax = Math.max(1, ...tagEntries.map(e => e[1]));
  const allTags = tagEntries.map(e => e[0]);
  const statusCount = Object.keys(STATUS).map(k => [k, all.filter(g => g.status === k).length]);
  const stMax = Math.max(1, ...statusCount.map(e => e[1]));
  const stColor = { completed: 'var(--green)', in_progress: 'var(--yellow)', dropped: 'var(--red)', planned: 'var(--dim)' };
  const pct = n => all.length ? Math.round(n / all.length * 100) : 0;

  $('#view-stats').innerHTML = `
    <div class="stats-grid">
      <div class="kpi"><span>Всего игр</span><b>${all.length}</b><small>за ${years.length} ${plural(years.length, 'год', 'года', 'лет')}</small></div>
      <div class="kpi"><span>Пройдено</span><b>${done}</b><small>${pct(done)}% от всех</small></div>
      <div class="kpi"><span>Есть записи</span><b>${rec}</b><small>${pct(rec)}% игр с прохождением</small></div>
      <div class="kpi"><span>Самый насыщенный год</span><b>${best ? best.y : '—'}</b><small>${best ? best.list.length + ' ' + plural(best.list.length, 'игра', 'игры', 'игр') : ''}</small></div>
    </div>

    <div class="panel">
      <h3>Игры по годам</h3>
      <div class="bars">
        ${byYear.map(({ y, list }) => `<div class="bar-col" data-y="${y}" title="${y}: ${list.length}">
          <span class="val">${list.length}</span>
          <div class="bar" style="height:${list.length / max * 100}%"></div>
          <span class="yl">${y}</span></div>`).join('')}
      </div>
    </div>

    <div class="panels-2" style="margin-top:16px">
      <div class="panel"><h3>По тегам</h3><div class="hbars">
        ${tagEntries.length ? tagEntries.map(([t, n]) => `<div class="hbar"><span>${esc(t)}</span><div class="track"><div class="fill" style="width:${n / tagMax * 100}%"></div></div><span class="n">${n}</span></div>`).join('') : '<span style="color:var(--dim)">Тегов пока нет</span>'}
      </div></div>
      <div class="panel"><h3>По статусу</h3><div class="hbars">
        ${statusCount.map(([k, n]) => `<div class="hbar"><span>${STATUS[k]}</span><div class="track"><div class="fill" style="width:${n / stMax * 100}%;background:${stColor[k]}"></div></div><span class="n">${n}</span></div>`).join('')}
      </div></div>
    </div>

    <div class="panel">
      <h3>Сводка по годам</h3>
      <table class="table ytable"><thead><tr><th>Год</th><th>Игр</th>${allTags.map(t => `<th>${esc(t)}</th>`).join('')}<th>С записью</th></tr></thead>
      <tbody>${[...byYear].reverse().map(({ y, list }) => `<tr data-y="${y}">
        <td><b>${y}</b></td><td>${list.length}</td>
        ${allTags.map(t => `<td>${list.filter(g => g.tags.includes(t)).length || '—'}</td>`).join('')}
        <td>${list.filter(hasRec).length}</td></tr>`).join('')}</tbody></table>
    </div>`;

  $('#view-stats').querySelectorAll('[data-y]').forEach(el => el.addEventListener('click', () => {
    state.year = +el.dataset.y;
    history.replaceState(null, '', '#' + state.year);
    setTab('games');
    window.scrollTo({ top: 0 });
  }));
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

init();
