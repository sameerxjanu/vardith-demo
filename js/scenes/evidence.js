// Scene 07. Evidence Pack: Exhibit-style report that ends with the Seal stamp.
import { h, icon, prefersReducedMotion, withIndustry } from '../dom.js';
import { renderEvidence } from '../evidence-render.js';

export default {
  id: 'evidence',
  nav: 'Evidence Pack',
  title: () => 'The Evidence Pack: every test result, failures included',
  intro: (data) => `Accuracy on ${data.evalData.accuracy.n} test questions, the red-team attacks and the AI policy, in one report.`,
  render(ctx, root) {
    const { data } = ctx;
    const { pack, stamp } = renderEvidence(data, { onOpenDoc: ctx.openDoc });
    root.append(
      h('div', { class: 'evidence-actions' },
        h('a', { class: 'btn btn-primary', href: `evidence/${data.industry.id}.pdf`, download: `vardith-evidence-pack-${data.industry.id}.pdf` }, 'Download the PDF', icon('arrow')),
        h('a', { class: 'btn', href: withIndustry('evidence/index.html', data.industry.id) }, 'Print version')),
      pack);
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) return null;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { stamp.classList.add('is-stamped'); observer.disconnect(); }
    }, { threshold: 0.6 });
    observer.observe(stamp);
    return { dispose: () => observer.disconnect() };
  },
};
