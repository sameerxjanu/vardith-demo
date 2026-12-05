// Print page for the Evidence Pack (evidence/index.html). Same data, same renderer as scene 06.
import { h } from './dom.js';
import { loadData } from './data.js';
import { renderEvidence } from './evidence-render.js';

const root = document.getElementById('pack-root');
document.getElementById('print-btn').addEventListener('click', () => window.print());

loadData('../').then((data) => {
  document.getElementById('fixture-banner').hidden = !data.isFixture;
  const { pack } = renderEvidence(data);
  pack.querySelectorAll('details').forEach((details) => { details.open = true; });
  root.replaceChildren(pack);
  document.documentElement.dataset.ready = 'true';
}).catch((err) => {
  console.error(err);
  root.replaceChildren(h('p', { class: 'load-error', text: `The Evidence Pack could not be loaded. ${err.message}` }));
  document.documentElement.dataset.ready = 'error';
});
