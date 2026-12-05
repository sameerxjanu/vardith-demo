// Runs before first paint so the chosen theme never flashes.
(function () {
  var stored = null;
  try { stored = localStorage.getItem('vardith-demo-theme'); } catch (err) { /* storage blocked: follow the system */ }
  var dark = stored ? stored === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
