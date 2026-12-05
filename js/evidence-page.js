// Print page for the Evidence Pack (evidence/index.html?industry=<id>): the one-page summary exhibit.
import { h, withIndustry } from './dom.js';
import { loadData } from './data.js';
import { renderSummary } from './evidence-render.js';

const root = document.getElementById('pack-root');
document.getElementById('print-btn').addEventListener('click', () => window.print());

loadData('../').then((data) => {
  document.getElementById('fixture-banner').hidden = !data.isFixture;
  document.getElementById('back-link').href = `${withIndustry('../index.html', data.industry.id)}#evidence`;
  document.title = `Vardith Evidence Pack, sample: ${data.org}`;
  root.replaceChildren(renderSummary(data).pack);
  document.documentElement.dataset.ready = 'true';
}).catch((err) => {
  console.error(err);
  root.replaceChildren(h('p', { class: 'load-error', text: `The Evidence Pack could not be loaded. ${err.message}` }));
  document.documentElement.dataset.ready = 'error';
});
