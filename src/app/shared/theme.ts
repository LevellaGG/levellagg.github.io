// Site color: 'pink' or 'green'
export function applyTheme(theme: string | undefined): void {
  const t = theme === 'green' ? 'green' : 'pink';
  document.documentElement.className = 'theme-' + t;
  localStorage.setItem('theme', t);
}
