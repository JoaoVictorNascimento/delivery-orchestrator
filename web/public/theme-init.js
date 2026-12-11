// Applies the saved theme before the first paint. Same rule as src/lib/theme.ts.
(() => {
  let saved = null;
  try {
    saved = localStorage.getItem('delivery-theme');
  } catch {}
  const dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
})();
