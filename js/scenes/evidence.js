// Scene 07. Evidence Pack: Exhibit-style report that ends with the Seal stamp.
import { h, icon, prefersReducedMotion, withIndustry } from '../dom.js';
import { renderEvidence } from '../evidence-render.js';

export default {
  id: 'evidence',
  nav: 'Evidence Pack',
  title: () => 'The Evidence Pack: every test result, failures included',
  intro: (data) => `The accuracy score on the ${data.evalData.accuracy.n}-question test set, the red-team results and the AI policy, in a report a risk committee can file.`,
  render(ctx, root) {
    const { data } = ctx;
    const { pack, stamp } = renderEvidence(data, { onOpenDoc: ctx.openDoc });
    root.append(
      h('div', { class: 'evidence-actions' },
        h('a', { class: 'btn btn-primary', href: `evidence/${data.industry.id}.pdf`, download: `vardith-evidence-pack-${data.industry.id}.pdf` }, 'Download the one-page PDF', icon('arrow')),
        h('a', { class: 'btn', href: withIndustry('evidence/index.html', data.industry.id) }, 'Open the print version')),
      pack);
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) return null;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { stamp.classList.add('is-stamped'); observer.disconnect(); }
    }, { threshold: 0.6 });
    observer.observe(stamp);
    return { dispose: () => observer.disconnect() };
  },
};
