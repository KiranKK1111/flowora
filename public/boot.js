// Applies the remembered theme before first paint so the window never flashes.
(function () {
  try {
    var saved = JSON.parse(localStorage.getItem('flowora.settings') || '{}');
    var theme = saved.theme || 'system';
    if (theme === 'system') {
      theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    document.documentElement.dataset.theme = theme;
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
