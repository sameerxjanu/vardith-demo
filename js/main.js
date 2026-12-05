// Boot, hash router, guided tour and the free question box.
import { h, bookHref, withIndustry, monogram } from './dom.js';
import { loadData } from './data.js';
import { init, getState, subscribe, setTour } from './store.js';
import { openDoc } from './viewer.js';
import signin from './scenes/signin.js';
import ask from './scenes/ask.js';
import permission from './scenes/permission.js';
import process from './scenes/process.js';
import audit from './scenes/audit.js';
import boundary from './scenes/boundary.js';
import evidence from './scenes/evidence.js';

const SCENES = [signin, ask, permission, process, audit, boundary, evidence];
const stage = document.getElementById('stage');
const $ = (id) => document.getElementById(id);

let data = null;
let current = null; // { scene, handle }
let pendingQuestion = null;

const sceneFromHash = () => SCENES.find((scene) => `#${scene.id}` === location.hash) || SCENES[0];
const currentUser = () => data.users.get(getState().role);

function go(id) {
  if (location.hash === `#${id}`) renderScene();
  else location.hash = `#${id}`;
}

const ctx = {
  get data() { return data; },
  user: currentUser,
  go,
  openDoc: (docId, paraId) => openDoc(data, currentUser(), docId, paraId),
  openDocAs: (user, docId, paraId) => openDoc(data, user, docId, paraId),
  takePending() { const text = pendingQuestion; pendingQuestion = null; return text; },
};

function renderScene(moveFocus = true) {
  const scene = sceneFromHash();
  const index = SCENES.indexOf(scene);
  if (current?.handle?.dispose) current.handle.dispose();

  const title = h('h1', { class: 'scene-title', tabindex: '-1', text: scene.title(data) });
  const body = h('div', { class: 'scene-body' });
  const section = h('section', { class: 'scene', id: `scene-${scene.id}`, 'aria-labelledby': 'scene-title' },
    h('header', { class: 'scene-head' },
      h('div', { class: 'scene-meta' },
        h('span', { class: 'mono-label mono-square', text: `Scene ${String(index + 1).padStart(2, '0')} of ${String(SCENES.length).padStart(2, '0')}` })),
      title,
      h('p', { class: 'scene-intro', text: data ? scene.intro(data) : '' })),
    body);
  title.id = 'scene-title';
  stage.replaceChildren(section);
  if (!data) return; // first paint: the heading shows while the recorded data loads
  current = { scene, handle: scene.render(ctx, body) || null };

  document.title = `${scene.nav} · Vardith product demo`;
  document.querySelectorAll('#scene-nav a').forEach((link) => {
    const active = link.getAttribute('href') === `#${scene.id}`;
    if (active) { link.setAttribute('aria-current', 'step'); link.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    else link.removeAttribute('aria-current');
  });
  paintTour();
  if (moveFocus) { window.scrollTo(0, 0); title.focus({ preventScroll: true }); }
}

function paintIndustries() {
  const list = $('industries');
  list.replaceChildren(list.firstElementChild, ...data.industries.map((item) => h('li', {},
    h('a', { href: `${withIndustry('index.html', item.id)}#signin`, 'aria-current': item.id === data.industry.id ? 'true' : null, text: item.label || item.id }))));
  $('header-context').replaceChildren(monogram(data), h('span', { text: data.org }));
  $('print-link').href = withIndustry('evidence/index.html', data.industry.id);
}

function paintChrome() {
  const user = currentUser();
  $('role-chip-label').textContent = user.role;
  $('role-chip-who').textContent = `· ${user.name}`;
  $('role-avatar').textContent = user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  $('ask-label').textContent = `Ask as ${user.role}`;
}

function paintTour() {
  const index = SCENES.indexOf(sceneFromHash());
  const touring = getState().tour;
  const next = SCENES[index + 1];
  $('tour-back').hidden = !touring;
  $('tour-next').hidden = !touring;
  $('tour-back').disabled = index === 0;
  $('tour-skip').textContent = touring ? 'Skip tour' : 'Restart tour';
  $('tour-label').replaceChildren(...(touring
    ? [h('span', { class: 'tour-word', text: 'Tour · step ' }), `${index + 1} of ${SCENES.length}`]
    : ['Free explore', h('span', { class: 'tour-word', text: ' · open any scene' })]));
  $('tour-fill').style.setProperty('--progress', String((index + 1) / SCENES.length));
  $('tour-next-text').replaceChildren(...(next ? ['Next', h('span', { class: 'tour-word', text: `: ${next.nav}` })] : ['Finish', h('span', { class: 'tour-word', text: ' tour' })]));
}

function wireChrome() {
  $('tour-back').addEventListener('click', () => { const i = SCENES.indexOf(sceneFromHash()); if (i > 0) go(SCENES[i - 1].id); });
  $('tour-next').addEventListener('click', () => {
    const next = SCENES[SCENES.indexOf(sceneFromHash()) + 1];
    if (next) go(next.id);
    else { setTour(false); paintTour(); $('ask-input').focus(); }
  });
  $('tour-skip').addEventListener('click', () => {
    const restart = !getState().tour;
    setTour(restart);
    if (restart) go(SCENES[0].id); else paintTour();
  });
  $('ask-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('ask-input');
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    input.value = '';
    if (current?.scene === ask && current.handle?.ask) {
      current.handle.ask(text);
      window.scrollTo({ top: 0 });
      document.getElementById('scene-title').focus({ preventScroll: true });
    } else {
      pendingQuestion = text;
      go('ask');
    }
  });
  document.querySelectorAll('.js-book').forEach((link) => { link.href = bookHref(); });
  const toggle = $('theme-toggle');
  const labelTheme = () => toggle.setAttribute('aria-label', document.documentElement.dataset.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  toggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('vardith-demo-theme', next); } catch (err) { /* storage blocked: the choice lasts for this page only */ }
    labelTheme();
  });
  labelTheme();
  window.addEventListener('hashchange', () => renderScene());
  let lastRole = getState().role;
  subscribe((state) => {
    if (state.role === lastRole) return;
    lastRole = state.role;
    paintChrome();
  });
}

renderScene(false);

loadData().then((loaded) => {
  data = loaded;
  init(data.firm.users[0].id, data.firm.users.map((user) => user.id));
  $('fixture-banner').hidden = !data.isFixture;
  paintIndustries();
  paintChrome();
  wireChrome();
  renderScene(false);
}).catch((err) => {
  console.error(err);
  stage.replaceChildren(h('p', { class: 'load-error', role: 'alert', text: `The demo data could not be loaded. ${err.message}` }));
});
