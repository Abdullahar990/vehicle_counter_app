// Runs before the first paint. A file of its own because the CSP allows no inline script.
{
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const saved = () => { try { return localStorage.getItem('theme'); } catch { return null; } };
  const apply = () => { document.documentElement.dataset.theme = saved() || (dark.matches ? 'dark' : 'light'); };
  dark.addEventListener('change', apply);
  apply();
}
