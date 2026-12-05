// Boot, hash router, guided tour and the free question box.
import { h, bookHref, withIndustry, monogram, initials } from './dom.js';
import { loadData } from './data.js';
import { init, getState, subscribe, setTour } from './store.js';
import { openDoc } from './viewer.js';

// Scene modules load on demand: the one in the address bar first, the rest when the page is idle.
// The first-paint headings are static HTML in index.html; these modules fill the scene once the data is in.
const SCENES = [
  { id: 'signin', nav: 'Sign in', load: () => import('./scenes/signin.js') },
  { id: 'ask', nav: 'Ask', load: () => import('./scenes/ask.js') },
  { id: 'permission', nav: 'Permission test', load: () => import('./scenes/permission.js') },
  { id: 'process', nav: 'Process a document', load: () => import('./scenes/process.js') },
  { id: 'audit', nav: 'Audit log', load: () => import('./scenes/audit.js') },
  { id: 'boundary', nav: 'Where your data goes', load: () => import('./scenes/boundary.js') },
  { id: 'evidence', nav: 'Evidence Pack', load: () => import('./scenes/evidence.js') },
];
const modules = new Map(); // scene id -> loaded scene module
const loadScene = (entry) => entry.load().then((mod) => { modules.set(entry.id, mod.default); return mod.default; });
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

function sceneFrame(entry, index, titleText, introText) {
  const body = h('div', { class: 'scene-body' });
  // First render: keep the heading that was painted from index.html and add the body under it.
  const early = stage.querySelector(`.early[data-early="${entry.id}"]`);
  const title = early?.querySelector('.scene-title') || h('h1', { class: 'scene-title' });
  const intro = early?.querySelector('.scene-intro') || h('p', { class: 'scene-intro' });
  if (title.textContent !== titleText) title.textContent = titleText;
  if (intro.textContent !== introText) intro.textContent = introText;
  title.id = 'scene-title';
  title.setAttribute('tabindex', '-1');
  const section = early || h('section', {},
    h('header', { class: 'scene-head' },
      h('div', { class: 'scene-meta' },
        h('span', { class: 'mono-label mono-square', text: `Scene ${String(index + 1).padStart(2, '0')} of ${String(SCENES.length).padStart(2, '0')}` })),
      title, intro));
  section.className = early ? 'scene is-first' : 'scene';
  section.id = `scene-${entry.id}`;
  section.setAttribute('aria-labelledby', 'scene-title');
  section.append(body);
  // The painted heading stays attached; only its siblings go.
  if (early) [...stage.children].forEach((child) => { if (child !== section) child.remove(); });
  else stage.replaceChildren(section);
  return { title, body };
}

function renderScene(moveFocus = true) {
  const entry = sceneFromHash();
  const index = SCENES.indexOf(entry);
  if (current?.handle?.dispose) current.handle.dispose();
  current = null;

  const scene = modules.get(entry.id);
  if (!scene) {
    // A scene still on its way: its name shows now and the scene fills in when ready.
    sceneFrame(entry, index, entry.nav, '');
    loadScene(entry).then(() => { if (data && sceneFromHash() === entry) renderScene(moveFocus); }).catch(showLoadError);
  } else {
    const { title, body } = sceneFrame(entry, index, scene.title(data), scene.intro(data));
    current = { id: entry.id, handle: scene.render(ctx, body) || null };
    if (moveFocus) { window.scrollTo(0, 0); title.focus({ preventScroll: true }); }
  }

  document.title = `${entry.nav} · Vardith product demo`;
  document.querySelectorAll('#scene-nav a').forEach((link) => {
    const active = link.getAttribute('href') === `#${entry.id}`;
    if (active) { link.setAttribute('aria-current', 'step'); link.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    else link.removeAttribute('aria-current');
  });
  paintTour();
}

function showLoadError(err) {
  console.error(err);
  stage.replaceChildren(h('p', { class: 'load-error', role: 'alert', text: `The demo could not be loaded. ${err.message}` }));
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
  $('role-avatar').textContent = initials(user.name);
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
    if (current?.id === 'ask' && current.handle?.ask) {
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

Promise.all([loadData(), loadScene(sceneFromHash())]).then(([loaded]) => {
  data = loaded;
  init(data.firm.users[0].id, data.firm.users.map((user) => user.id));
  $('fixture-banner').hidden = !data.isFixture;
  paintIndustries();
  paintChrome();
  wireChrome();
  renderScene(false);
  // Fetch the other scenes while the page is idle, so moving between them is instant.
  const warm = () => SCENES.filter((entry) => !modules.has(entry.id)).forEach((entry) => loadScene(entry).catch(() => {}));
  if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 4000 }); else setTimeout(warm, 1500);
}).catch(showLoadError);
