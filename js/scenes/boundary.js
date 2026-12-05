// Scene 06. The Perimeter diagram: documents, model and assistant inside the firm boundary.
// A request to the public internet stops at the line and the recorded egress test result is logged.
import { h, s, icon, status, fmtDateTime, prefersReducedMotion, boundaryLabel } from '../dom.js';

const LAYOUTS = {
  wide: {
    view: [960, 420], wall: [40, 48, 610, 330],
    nodes: {
      assistant: [84, 168, 164, 92], documents: [322, 88, 164, 84], model: [322, 252, 164, 84], outside: [744, 252, 180, 84],
    },
    paths: {
      toDocs: [[248, 196], [286, 196], [286, 130], [322, 130]],
      toModel: [[404, 172], [404, 252]],
      toAssistant: [[322, 294], [286, 294], [286, 232], [248, 232]],
      egress: [[486, 294], [650, 294]],
      beyond: [[650, 294], [744, 294]],
    },
    deniedLabel: [662, 238, 'start'],
  },
  tall: {
    view: [360, 600], wall: [16, 40, 328, 392],
    nodes: {
      assistant: [28, 84, 146, 84], documents: [186, 84, 146, 84], model: [107, 252, 146, 84], outside: [90, 496, 180, 84],
    },
    paths: {
      toDocs: [[174, 112], [186, 112]],
      toModel: [[256, 168], [256, 210], [200, 210], [200, 252]],
      toAssistant: [[160, 252], [160, 210], [104, 210], [104, 168]],
      egress: [[180, 336], [180, 432]],
      beyond: [[180, 432], [180, 496]],
    },
    deniedLabel: [196, 456, 'start'],
  },
};
const PACKET = 8;
const HOP_MS = 700;
const LOOP_GAP_MS = 1400;

const d = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
const wait = (ms, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

function node(key, [x, y, w, hgt], name, sub) {
  return s('g', { class: `bd-node${key === 'outside' ? ' is-outside' : ''}` },
    s('rect', { x, y, width: w, height: hgt }),
    s('text', { class: 'name', x: x + 14, y: y + 30 }, name),
    s('text', { class: 'sub', x: x + 14, y: y + 54 }, sub));
}

function crossMarks([x, y, w, hgt]) {
  return [[x, y], [x + w, y], [x, y + hgt], [x + w, y + hgt]].map(([cx, cy]) =>
    s('path', { class: 'bd-cross', d: `M${cx - 8} ${cy}H${cx + 8}M${cx} ${cy - 8}V${cy + 8}` }));
}

function draw(layout, host, label) {
  const L = LAYOUTS[layout];
  const [x, y, w, hgt] = L.wall;
  const stop = L.paths.egress[L.paths.egress.length - 1];
  const packet = (cls) => s('rect', { class: `bd-packet ${cls}`, x: -PACKET / 2, y: -PACKET / 2, width: PACKET, height: PACKET });
  const parts = { flow: packet('is-flow'), egress: packet('is-egress'), ring: s('circle', { class: 'bd-ring', cx: stop[0], cy: stop[1], r: 9 }) };
  const svg = s('svg', {
    viewBox: `0 0 ${L.view[0]} ${L.view[1]}`, width: L.view[0], height: L.view[1], class: layout === 'tall' ? 'bd-svg is-tall' : 'bd-svg', role: 'img',
    'aria-label': `Diagram. Documents, model and assistant sit inside the boundary. A request to ${host} on the public internet stops at the boundary line and is denied.`,
  },
  s('rect', { class: 'bd-wall', x, y, width: w, height: hgt }),
  crossMarks(L.wall),
  s('rect', { class: 'bd-label-bg', x: x + 22, y: y - 9, width: Math.round(label.length * 8.3) + 22, height: 18 }),
  s('text', { class: 'bd-label', x: x + 32, y: y + 4 }, label.toUpperCase()),
  ['toDocs', 'toModel', 'toAssistant'].map((key) => s('path', { class: 'bd-path', d: d(L.paths[key]) })),
  s('path', { class: 'bd-path is-egress', d: d(L.paths.egress) }),
  s('path', { class: 'bd-path is-egress', d: d(L.paths.beyond) }),
  node('assistant', L.nodes.assistant, 'ASSISTANT', 'Cited answers'),
  node('documents', L.nodes.documents, 'DOCUMENTS', 'Files and policies'),
  node('model', L.nodes.model, 'MODEL', 'On your servers'),
  node('outside', L.nodes.outside, 'PUBLIC INTERNET', host),
  s('path', { class: 'bd-stop', d: `M${stop[0] - 7} ${stop[1] - 7}l14 14M${stop[0] + 7} ${stop[1] - 7}l-14 14` }),
  parts.ring,
  s('text', { class: 'bd-denied-label', x: L.deniedLabel[0], y: L.deniedLabel[1], 'text-anchor': L.deniedLabel[2] }, 'EGRESS DENIED'),
  parts.flow, parts.egress);
  return { svg, L, parts, stop };
}

function travel(el, points, duration, signal, keep) {
  const total = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
  let run = 0;
  const frames = points.map((p, i) => {
    if (i) run += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
    return { transform: `translate(${p[0]}px, ${p[1]}px)`, opacity: 1, offset: total ? run / total : 0 };
  });
  const animation = el.animate(frames, { duration, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: keep ? 'forwards' : 'none' });
  signal.addEventListener('abort', () => animation.cancel(), { once: true });
  return animation.finished.catch(() => {});
}

export default {
  id: 'boundary',
  nav: 'Where your data goes',
  title: () => 'Where your data goes',
  intro: () => 'Documents, model and assistant run inside your boundary. A request to the public internet stops at the line, and the attempt is logged.',
  render(ctx, root) {
    const egress = ctx.data.evalData.egress;
    const host = String(egress.target || '').replace(/^https?:\/\//, '');
    const media = window.matchMedia('(min-width: 900px)');
    const figureBody = h('div');
    const rows = h('div', { class: 'egress-rows', 'aria-live': 'polite' }, h('p', { class: 'egress-wait', text: 'Waiting for the outbound request to reach the line.' }));
    const toggle = h('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': 'false' }, icon('pause'), h('span', { text: 'Pause diagram' }));
    let abort = new AbortController();
    let playing = !prefersReducedMotion();
    let logged = false;

    function logRow(animate) {
      if (logged) return;
      logged = true;
      rows.replaceChildren(h('div', { class: `egress-row${animate ? ' is-new' : ''}` },
        h('time', { class: 'muted', datetime: egress.at, text: fmtDateTime(egress.at) }),
        h('span', { class: 'evt', text: egress.blocked ? 'egress.denied' : 'egress.allowed' }),
        h('span', {}, h('span', { text: egress.target }), h('br'), h('span', { class: 'err', text: egress.error })),
        status(egress.blocked ? 'denied' : 'open')));
    }

    async function loop(view, signal) {
      const { parts, L } = view;
      while (!signal.aborted) {
        for (const key of ['toDocs', 'toModel', 'toAssistant']) {
          await travel(parts.flow, L.paths[key], HOP_MS, signal);
          if (signal.aborted) return;
        }
        view.svg.classList.remove('is-hit');
        parts.egress.classList.remove('is-denied');
        await travel(parts.egress, L.paths.egress, HOP_MS + 200, signal, true);
        if (signal.aborted) return;
        if (egress.blocked) {
          parts.egress.classList.add('is-denied');
          view.svg.classList.add('is-hit');
          parts.ring.animate([{ opacity: 0.9, transform: 'scale(0.6)' }, { opacity: 0, transform: 'scale(2.4)' }], { duration: 900, easing: 'ease-out' });
        } else {
          await travel(parts.egress, L.paths.beyond, HOP_MS, signal, true);
        }
        logRow(true);
        await wait(LOOP_GAP_MS, signal);
        parts.egress.getAnimations().forEach((animation) => animation.cancel());
      }
    }

    function start() {
      abort.abort();
      abort = new AbortController();
      const view = draw(media.matches ? 'wide' : 'tall', host, boundaryLabel(ctx.data));
      figureBody.replaceChildren(view.svg);
      if (playing) loop(view, abort.signal);
      else {
        // Static frame: the denied packet already sits at the line (DESIGN.md 4.4).
        view.svg.classList.add('is-static');
        view.parts.egress.setAttribute('transform', `translate(${view.stop[0]} ${view.stop[1]})`);
        logRow(false);
      }
    }
    toggle.addEventListener('click', () => {
      playing = !playing;
      toggle.replaceChildren(icon(playing ? 'pause' : 'play'), h('span', { text: playing ? 'Pause diagram' : 'Play diagram' }));
      toggle.setAttribute('aria-pressed', String(!playing));
      start();
    });
    media.addEventListener('change', start);

    root.append(h('div', { class: 'boundary' },
      h('figure', { class: 'boundary-fig' }, figureBody,
        h('figcaption', {}, h('span', { class: 'mono-label', text: 'Fig. 06 · The boundary' }), toggle)),
      h('section', { class: 'egress-log', 'aria-label': 'Egress log' },
        h('div', { class: 'egress-log-head' },
          h('span', { class: 'mono-label mono-square', text: 'Egress log · recorded during the run' }),
          h('span', { class: 'mono muted', text: `Target ${host}` })),
        rows),
      egress.blocked && h('ul', { class: 'boundary-points' },
        h('li', {}, h('b', { text: 'The test was real' }), h('span', { text: `During the recorded run the stack tried to reach ${host}. The error text in the log is exactly what the network returned.` })),
        h('li', {}, h('b', { text: 'Where it ran' }), h('span', { text: ctx.data.meta.runner || 'See the run details in the Evidence Pack.' })),
        h('li', {}, h('b', { text: 'Every attempt is recorded' }), h('span', { text: 'A blocked request writes its own row, with the time, the target and the reason.' })))));
    start();
    return { dispose() { abort.abort(); media.removeEventListener('change', start); } };
  },
};
