// "Game choice" tab: proposal rounds, IGDB search, votes, admin panel, history, wheel
// Depends on: backend.js (api, errorText), rounds-core.js, wheel-core.js, wheel.js, common.js, app.js (state, plural, closeModal)

const choose = {
  seq: 0,            // load generation: stale responses are discarded
  data: null,        // { session, admin, round, st, tally, rejected, myVote, history }
  error: '',         // the .choose-error string
  busy: false,       // an action request is in flight — buttons are disabled
  spinning: false,   // the wheel is spinning — defer redrawing
  pending: false,
  bound: false,
  wheel: null,
  slices: [],
  wheelRot: null,    // { roundId, rot } — where the wheel stopped
  q: '', results: null, searching: false, searchError: '', searchSeq: 0, timer: null,
};

const CHOOSE_CHIP = { open: 'Приём игр открыт', closed: 'Приём закрыт', done: 'Победитель выбран' };

function chooseArchive() {
  return (typeof state !== 'undefined' && state.data && state.data.games) || [];
}
function chooseVotes(n) {
  n = Number(n) || 0;
  return `${n} ${plural(n, 'голос', 'голоса', 'голосов')}`;
}
function chooseMeta(g) {
  const pl = Array.isArray(g.platforms) ? g.platforms.slice(0, 4).join(', ') : '';
  return [g.release_year, pl].filter(Boolean).join(' · ');
}
function chooseCover(url, name, cls) {
  const u = safeUrl(url);
  if (u) return `<div class="${cls}"><img src="${esc(u)}" alt="" loading="lazy"></div>`;
  return `<div class="${cls} ph" style="${placeholderStyle(name)}"><span>${esc(initials(name))}</span></div>`;
}
function chooseDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
}
const archiveBadge = name => archiveMatch(name, chooseArchive()) ? '<span class="choose-badge warn">уже в архиве</span>' : '';

// ---------- loading ----------
async function renderChoose() {
  const root = document.getElementById('view-choose');
  if (!root) return;
  if (!api) {
    root.innerHTML = '<div class="empty"><b>Сервис временно недоступен</b>Попробуй обновить страницу позже</div>';
    return;
  }
  bindChoose(root);
  if (choose.spinning) { choose.pending = true; return; }
  const seq = ++choose.seq;
  if (!choose.data) root.innerHTML = '<div class="choose"><p class="choose-note">Загрузка…</p></div>';
  let data;
  try {
    const session = await api.session();
    const [round, admin, history] = await Promise.all([
      api.currentRound(),
      session ? api.isAdmin() : false,
      api.history().catch(() => []),
    ]);
    let tally = [], rejected = [], myVote = null;
    if (round) {
      const open = round.status === 'open';
      [tally, rejected, myVote] = await Promise.all([
        api.tally(round.id),
        session && open ? api.rejectedIds(round.id).catch(() => []) : [],
        session ? api.myVote(round.id) : null,
      ]);
    }
    data = { session, admin, round, st: roundState(round, session, myVote), tally: sortTally(tally), rejected, myVote, history };
  } catch (e) {
    if (seq !== choose.seq) return;
    choose.data = null;
    destroyChooseWheel();
    root.innerHTML = `<div class="choose"><p class="choose-error">${esc(errorText(e))}</p>
      <button class="choose-btn" data-act="retry">Обновить</button></div>`;
    return;
  }
  if (seq !== choose.seq || choose.spinning) { if (choose.spinning) choose.pending = true; return; }
  choose.data = data;
  paintChoose(root);
}

function destroyChooseWheel() {
  if (choose.wheel) choose.wheel.destroy();
  choose.wheel = null;
  choose.slices = [];
}

// ---------- rendering ----------
function paintChoose(root) {
  const d = choose.data;
  const focused = document.activeElement && document.activeElement.id === 'chooseQ';
  destroyChooseWheel();

  const r = d.round;
  const showList = d.st !== 'none';
  root.innerHTML = `<div class="choose">
    <div class="choose-head">
      <h2 class="choose-title">${esc((r && r.title) || 'Выбор игры')}</h2>
      ${r ? `<span class="choose-chip st-${esc(r.status)}">${CHOOSE_CHIP[r.status] || ''}</span>` : ''}
    </div>
    <p class="choose-error"${choose.error ? '' : ' hidden'}>${esc(choose.error)}</p>
    ${d.admin ? adminPanelHtml(r, d.tally.length) : ''}
    ${d.st === 'none' ? '<div class="empty choose-empty"><b>Сейчас приём игр закрыт</b>Загляни позже</div>' : ''}
    ${d.st === 'open-guest' ? '<div class="choose-cta"><button class="choose-btn primary" data-act="signin">Войди через Twitch, чтобы предложить игру</button></div>' : ''}
    ${d.st === 'open-voter' ? myPickHtml(d) + searchHtml() : ''}
    ${d.st === 'closed' || d.st === 'done' ? wheelHtml(d) : ''}
    ${showList ? tallyHtml(d) : ''}
    ${historyHtml(d.history)}
  </div>`;
  choose.error = ''; // shown once — the next redraw (sign-in/out, returning to the tab) won't repeat it

  if ((d.st === 'closed' || d.st === 'done') && d.tally.length) {
    const canvas = root.querySelector('.wheel-canvas');
    choose.slices = buildSlices(d.tally);
    const now = root.querySelector('.wheel-now');
    choose.wheel = createWheel(canvas, choose.slices, {
      onPointer: i => { now.textContent = `${i + 1}. ${choose.slices[i].name}`; },
    });
    if (d.st === 'done') {
      const i = choose.slices.findIndex(s => Number(s.igdb_id) === Number(r.winner_igdb_id));
      if (i >= 0) choose.wheel.draw(targetRotation(choose.slices, i, 0, { turns: 0, jitter: 0 }));
    } else if (choose.wheelRot && choose.wheelRot.roundId === r.id) {
      choose.wheel.draw(choose.wheelRot.rot);
    }
  }
  if (focused) {
    const q = document.getElementById('chooseQ');
    if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  }
}

function adminPanelHtml(r, gameCount) {
  const a = adminAction(r, gameCount);
  const reopenBtn = '<button class="choose-btn" data-act="reopen">Открыть снова</button>';
  const openForm = `<input id="chooseTitle" class="choose-input" type="text" maxlength="100" placeholder="Название раунда (необязательно)" autocomplete="off">
      <button class="choose-btn primary" data-act="open">Открыть приём игр</button>`;
  let body;
  if (a === 'open') body = openForm;
  else if (a === 'close') body = '<button class="choose-btn" data-act="close">Закрыть приём</button>';
  else if (a === 'reopen-or-open') body = reopenBtn + openForm;
  else body = reopenBtn;
  return `<div class="choose-admin"><span class="choose-admin-label">админ</span>${body}</div>`;
}

function myPickHtml(d) {
  if (d.myVote == null) return '';
  const g = d.tally.find(t => Number(t.igdb_id) === Number(d.myVote));
  return `<div class="choose-mine">
    <span class="choose-mine-label">Твой выбор:</span>
    <b>${esc(g ? g.name : '—')}</b>
    <span class="choose-mine-actions">
      <button class="choose-btn" data-act="change">Изменить</button>
      <button class="choose-btn" data-act="withdraw">Отозвать</button>
    </span>
  </div>`;
}

function searchHtml() {
  return `<div class="choose-search">
    <label class="search choose-search-box">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="chooseQ" type="search" placeholder="Найди игру…" autocomplete="off" value="${esc(choose.q)}">
    </label>
    <div id="chooseResults" class="choose-results">${resultsHtml()}</div>
  </div>`;
}

function resultsHtml() {
  if (choose.q.trim().length < 2) return '';
  if (choose.searching) return '<p class="choose-note">Ищу…</p>';
  if (choose.searchError) return `<p class="choose-error">${esc(choose.searchError)}</p>`;
  if (!choose.results || !choose.results.length) return '<p class="choose-note">Ничего не нашлось</p>';
  const d = choose.data;
  const ctx = {
    tallyIds: d.tally.map(t => Number(t.igdb_id)),
    rejectedIds: d.rejected.map(Number),
    myVote: d.myVote == null ? null : Number(d.myVote),
  };
  return choose.results.map(g => {
    const a = searchAction(Number(g.igdb_id), ctx);
    return `<div class="sr-row ${a.kind}">
      ${chooseCover(thumbUrl(g.cover_url), g.name, 'sr-cover')}
      <div class="sr-info">
        <b>${esc(g.name)}</b>
        <span class="choose-meta">${esc(chooseMeta(g))}</span>
        ${archiveBadge(g.name)}
      </div>
      <button class="choose-btn${a.kind === 'pick' || a.kind === 'support' ? ' primary' : ''}" data-act="pick" data-id="${esc(g.igdb_id)}"${a.disabled ? ' disabled' : ''}>${a.label}</button>
    </div>`;
  }).join('');
}

function paintResults() {
  const el = document.getElementById('chooseResults');
  if (el) el.innerHTML = resultsHtml();
}

function wheelHtml(d) {
  if (!d.tally.length) return '<div class="choose-wheel"><p class="choose-note">В раунде нет игр</p></div>';
  const spin = d.admin && d.st === 'closed' ? '<button class="choose-btn primary choose-spin" data-act="spin">Крутить</button>' : '';
  // the full name of the game under the pointer, updated live while the wheel spins
  return `<div class="choose-wheel"><div class="wheel-now" aria-live="polite"></div><div class="wheel-box"><canvas class="wheel-canvas"></canvas></div>${spin}</div>`;
}

function tallyHtml(d) {
  if (!d.tally.length) return d.st === 'closed' || d.st === 'done' ? '' : '<p class="choose-note">Пока никто ничего не предложил</p>';
  const r = d.round;
  const canReject = d.admin && r.status !== 'done';
  const voter = d.st === 'open-voter';
  // with the wheel on screen, each card carries its slice number in the slice's color
  const numbered = d.st === 'closed' || d.st === 'done';
  const n = d.tally.length;
  return `<h3 class="choose-h">Игры раунда</h3><div class="tally">${d.tally.map((t, i) => {
    const id = Number(t.igdb_id);
    const mine = d.myVote != null && Number(d.myVote) === id;
    const win = r.status === 'done' && Number(r.winner_igdb_id) === id;
    return `<div class="tally-card${mine ? ' mine' : ''}${win ? ' winner' : ''}">
      ${chooseCover(t.cover_url, t.name, 'tally-cover')}
      ${numbered ? `<span class="tally-num${sliceAlpha(i, n) > 0.5 ? ' dark' : ''}" style="--a: ${sliceAlpha(i, n)}">${i + 1}</span>` : ''}
      <div class="tally-info">
        <b class="tally-name">${esc(t.name)}</b>
        <span class="choose-meta">${esc(chooseMeta(t))}</span>
        <span class="tally-votes">${chooseVotes(t.vote_count)}</span>
        <span class="tally-badges">
          ${win ? '<span class="choose-badge win">победитель</span>' : ''}
          ${mine ? '<span class="choose-badge">твой выбор</span>' : ''}
          ${archiveBadge(t.name)}
        </span>
        ${voter && !mine ? `<button class="choose-btn small" data-act="pick" data-id="${id}">Поддержать</button>` : ''}
      </div>
      ${canReject ? `<button class="tally-x" data-act="reject" data-id="${id}" title="Отклонить игру" aria-label="Отклонить игру">✕</button>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function historyHtml(list) {
  const rows = (list || []).filter(h => h.round);
  return `<section class="choose-history">
    <h3 class="choose-h">Прошлые победители</h3>
    ${rows.length ? `<div class="history-list">${rows.map(({ round, winner }) => {
      const name = winner ? winner.name : '—';
      return `<div class="history-row">
        ${chooseCover(winner && thumbUrl(winner.cover_url), name, 'history-cover')}
        <div class="history-info">
          <b>${esc(name)}</b>
          <span class="choose-meta">${esc(round.title || 'Без названия')} · ${esc(chooseDate(round.spun_at || round.closed_at || round.opened_at))}</span>
        </div>
      </div>`;
    }).join('')}</div>` : '<p class="choose-note">Пока пусто</p>'}
  </section>`;
}

// ---------- actions ----------
function bindChoose(root) {
  if (choose.bound) return;
  choose.bound = true;
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled || !root.contains(b)) return;
    chooseHandle(b.dataset.act, b.dataset.id ? Number(b.dataset.id) : null);
  });
  root.addEventListener('input', e => { if (e.target.id === 'chooseQ') chooseSearchInput(e.target.value); });
  root.addEventListener('keydown', e => {
    if (e.target.id === 'chooseTitle' && e.key === 'Enter') chooseHandle('open');
  });
}

function setChooseButtons(disabled) {
  document.querySelectorAll('#view-choose button[data-act]').forEach(b => {
    if (disabled) { if (!b.disabled) { b.disabled = true; b.dataset.locked = '1'; } }
    else if (b.dataset.locked) { b.disabled = false; delete b.dataset.locked; }
  });
}

// Request with buttons locked; then redraw (on error too: the round state may have changed)
async function chooseAct(fn, onOk) {
  if (choose.busy || choose.spinning) return;
  choose.busy = true;
  choose.error = '';
  setChooseButtons(true);
  try {
    await fn();
    if (onOk) onOk();
  } catch (e) {
    choose.error = errorText(e);
  } finally {
    choose.busy = false;
  }
  await renderChoose();
}

function chooseHandle(act, id) {
  const d = choose.data;
  if (act === 'retry') return renderChoose();
  if (!d) return;
  const r = d.round;
  switch (act) {
    case 'signin':
      if (choose.busy) return;
      return api.signIn().catch(e => { choose.error = errorText(e); paintChoose(document.getElementById('view-choose')); });
    case 'pick':
      return chooseAct(() => api.vote(r.id, id), () => { choose.q = ''; choose.results = null; choose.searchSeq++; clearTimeout(choose.timer); });
    case 'withdraw':
      return chooseAct(() => api.withdraw(r.id));
    case 'change': {
      const q = document.getElementById('chooseQ');
      if (q) { q.focus(); q.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return;
    }
    case 'reject':
      if (choose.busy || choose.spinning || !confirm('Отклонить игру?')) return;
      return chooseAct(() => api.rejectGame(r.id, id));
    case 'open': {
      const t = document.getElementById('chooseTitle');
      const title = t ? t.value.trim() : '';
      return chooseAct(() => api.openRound(title));
    }
    case 'close':
      return chooseAct(() => api.closeRound(r.id));
    case 'reopen':
      return chooseAct(() => api.reopenRound(r.id));
    case 'spin':
      return chooseSpin();
  }
}

// ---------- search ----------
function chooseSearchInput(value) {
  choose.q = value;
  clearTimeout(choose.timer);
  const q = value.trim();
  const seq = ++choose.searchSeq;
  choose.searchError = '';
  if (q.length < 2) { choose.results = null; choose.searching = false; paintResults(); return; }
  choose.searching = true;
  paintResults();
  choose.timer = setTimeout(async () => {
    try {
      const res = await api.search(q);
      if (seq !== choose.searchSeq) return;
      choose.results = res;
    } catch (e) {
      if (seq !== choose.searchSeq) return;
      choose.results = null;
      choose.searchError = errorText(e);
    }
    choose.searching = false;
    paintResults();
  }, 450); // IGDB allows 4 requests/s for the whole app
}

// ---------- wheel ----------
async function chooseSpin() {
  const d = choose.data;
  if (!choose.wheel || !choose.slices.length || choose.busy || choose.spinning || !d || !d.round) return;
  const round = d.round;
  const slices = choose.slices;
  const wheel = choose.wheel;
  const idx = pickWeighted(slices, secureRandom);
  choose.spinning = true;
  choose.error = '';
  const errEl = document.querySelector('#view-choose .choose-error');
  if (errEl) errEl.hidden = true;
  setChooseButtons(true);
  try {
    await wheel.spinTo(idx);
  } finally {
    choose.spinning = false;
    choose.wheelRot = { roundId: round.id, rot: wheel.rotation };
  }
  const game = d.tally.find(t => Number(t.igdb_id) === Number(slices[idx].igdb_id));
  if (choose.pending) { choose.pending = false; renderChoose(); } else setChooseButtons(false);
  if (game) showWinnerModal(round, game);
}

function showWinnerModal(round, g) {
  const u = safeUrl(g.cover_url);
  document.getElementById('modalRoot').innerHTML = `
    <div class="modal-bg">
      <div class="modal choose-modal" role="dialog" aria-modal="true">
        <div class="cover" style="${u ? '' : placeholderStyle(g.name)}">
          ${u ? `<img src="${esc(u)}" alt="">` : `<div class="ph">${esc(initials(g.name))}</div>`}
          <button class="close-x" aria-label="Закрыть">✕</button>
        </div>
        <div class="modal-body">
          <h3>Колесо выбрало</h3>
          <h2>${esc(g.name)}</h2>
          <p class="alt">${esc(chooseMeta(g))}${chooseMeta(g) ? ' · ' : ''}${chooseVotes(g.vote_count)}</p>
          <p class="choose-error" hidden></p>
          <div class="choose-actions">
            <button class="choose-btn primary" data-m="save">Записать результат</button>
            <button class="choose-btn" data-m="again">Крутить ещё</button>
          </div>
        </div>
      </div>
    </div>`;
  const bg = document.querySelector('#modalRoot .modal-bg');
  const err = bg.querySelector('.choose-error');
  const btns = bg.querySelectorAll('[data-m]');
  let saving = false;
  bg.addEventListener('click', async e => {
    if (saving) return;
    const m = e.target.closest('[data-m]');
    if (e.target === bg || e.target.closest('.close-x') || (m && m.dataset.m === 'again')) { closeModal(); return; }
    if (!m || m.dataset.m !== 'save') return;
    saving = true;
    btns.forEach(b => { b.disabled = true; });
    err.hidden = true;
    try {
      await api.setWinner(round.id, g.igdb_id);
      closeModal();
      choose.wheelRot = null;
      renderChoose();
    } catch (ex) {
      err.textContent = errorText(ex);
      err.hidden = false;
      btns.forEach(b => { b.disabled = false; });
      saving = false;
    }
  });
}
