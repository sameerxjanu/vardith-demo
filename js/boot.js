// Runs before first paint so the right scene heading shows at once. The demo has one light theme.
// It also starts the data downloads for the industry in the address bar, so they run alongside the scripts
// instead of after them. The file list must match FILES and extract.json in data.js.
(function () {
  var scene = window.location.hash.slice(1);
  var known = ['signin', 'ask', 'permission', 'process', 'audit', 'boundary', 'evidence'];
  document.documentElement.dataset.scene = known.indexOf(scene) >= 0 ? scene : 'signin';

  var wanted = new URLSearchParams(window.location.search).get('industry');
  var id = /^[a-z0-9-]+$/.test(wanted || '') ? wanted : 'law';
  var files = ['industries'].concat(['firm', 'corpus', 'questions', 'answers', 'eval', 'extract'].map(function (name) { return id + '/' + name; }));
  files.forEach(function (name) {
    var link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'fetch';
    link.crossOrigin = 'anonymous';
    link.href = 'data/' + name + '.json';
    document.head.appendChild(link);
  });
})();
