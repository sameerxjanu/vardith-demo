// Runs before first paint so the chosen theme never flashes and the right scene heading shows at once.
(function () {
  var stored = null;
  try { stored = localStorage.getItem('vardith-demo-theme'); } catch (err) { /* storage blocked: follow the system */ }
  var dark = stored ? stored === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  var scene = window.location.hash.slice(1);
  var known = ['signin', 'ask', 'permission', 'process', 'audit', 'boundary', 'evidence'];
  document.documentElement.dataset.scene = known.indexOf(scene) >= 0 ? scene : 'signin';
})();
