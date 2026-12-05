// Scene 06. Evidence Pack: Exhibit-style report that ends with the Seal stamp.
import { h, icon, prefersReducedMotion } from '../dom.js';
import { renderEvidence } from '../evidence-render.js';

export default {
  id: 'evidence',
  nav: 'Evidence Pack',
  title: () => 'The Evidence Pack: every test result, failures included',
  intro: (data) => `The accuracy score on the ${data.evalData.accuracy.n}-question test set, the red-team results and the firm's AI policy, in a report a risk committee can file.`,
  render(ctx, root) {
    const { pack, stamp } = renderEvidence(ctx.data, { onOpenDoc: ctx.openDoc });
    root.append(
      h('div', { class: 'evidence-actions' },
        h('a', { class: 'btn btn-primary', href: 'evidence/vardith-evidence-pack-sample.pdf', download: '' }, 'Download the sample PDF', icon('arrow')),
        h('a', { class: 'btn', href: 'evidence/index.html' }, 'Open the print version')),
      pack);
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) return null;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { stamp.classList.add('is-stamped'); observer.disconnect(); }
    }, { threshold: 0.6 });
    observer.observe(stamp);
    return { dispose: () => observer.disconnect() };
  },
};
