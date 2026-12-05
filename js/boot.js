// Runs before first paint so the right scene heading shows at once. The demo has one light theme.
(function () {
  var scene = window.location.hash.slice(1);
  var known = ['signin', 'ask', 'permission', 'process', 'audit', 'boundary', 'evidence'];
  document.documentElement.dataset.scene = known.indexOf(scene) >= 0 ? scene : 'signin';
})();
