// Общие помощники для сайта и админки
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const STATUS = {
  completed: 'Пройдено',
  in_progress: 'В процессе',
  dropped: 'Брошено',
  planned: 'В планах',
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Ссылка безопасна, только если это http(s) или локальный путь
function safeUrl(u) {
  u = String(u || '').trim();
  if (u.startsWith('/uploads/')) return u.slice(1); // относительный путь: работает и локально, и на хостинге
  return /^(https?:)?\/\//i.test(u) || u.startsWith('/') || u.startsWith('uploads/') ? u : '';
}

// Стабильный градиент-заглушка по названию игры
function hashHue(str) {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 360;
}
function placeholderStyle(title) {
  // чёрный экран с неоновой сеткой; положение свечения зависит от названия
  const h = hashHue(title);
  const x = 20 + (h % 60), y = 20 + ((h * 7) % 60);
  return `background:
    radial-gradient(circle at ${x}% ${y}%, rgba(var(--neon-rgb), .22), transparent 55%),
    linear-gradient(rgba(var(--neon-rgb), .13) 1px, transparent 1px) 0 0 / 18px 18px,
    linear-gradient(90deg, rgba(var(--neon-rgb), .13) 1px, transparent 1px) 0 0 / 18px 18px,
    #000;`;
}
function initials(title) {
  const words = String(title).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
}
function coverHtml(g) {
  const url = safeUrl(g.cover);
  if (url) return `<img src="${esc(url)}" alt="" loading="lazy">`;
  return `<div class="ph">${esc(initials(g.title))}</div>`;
}
function coverStyle(g) { return safeUrl(g.cover) ? '' : placeholderStyle(g.title); }

// Определяем площадку по ссылке
function linkSource(url, label) {
  const u = String(url).toLowerCase();
  if (u.includes('vkvideo.ru') || u.includes('vk.com/video') || u.includes('vk.ru/video')) return { cls: 'vkv', name: 'VK Видео' };
  if (u.includes('vk.com') || u.includes('vk.ru')) return { cls: 'vk', name: 'VK' };
  if (u.includes('youtu')) return { cls: 'yt', name: 'YouTube' };
  if (u.includes('twitch')) return { cls: 'tw', name: 'Twitch' };
  return { cls: '', name: label || 'Ссылка' };
}

function sortGames(games) {
  return [...games].sort((a, b) =>
    (startKey(b) - startKey(a)) || a.title.localeCompare(b.title, 'ru'));
}

function normalize(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }

// Цвет сайта: 'pink' или 'green' (выбирается в админке)
function applyTheme(theme) {
  theme = theme === 'green' ? 'green' : 'pink';
  document.documentElement.className = 'theme-' + theme;
  localStorage.setItem('theme', theme);
}

// Период прохождения: «ноя – дек 2026», «ноя 2026 – янв 2027», «ноя 2026 – сейчас»
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
function periodText(g) {
  const m = n => MONTHS_SHORT[n - 1];
  const start = g.month ? m(g.month) : '';
  if (g.endMonth) {
    if (g.endYear === g.year) return `${start || '?'} – ${m(g.endMonth)} ${g.year}`;
    return `${[start, g.year].filter(Boolean).join(' ')} – ${m(g.endMonth)} ${g.endYear}`;
  }
  const s = [start, g.year].filter(Boolean).join(' ');
  return g.status === 'in_progress' ? `${s} – сейчас` : s;
}
// Для сортировки: начало прохождения в месяцах
function startKey(g) { return g.year * 12 + (g.month || 0); }
