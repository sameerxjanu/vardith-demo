// Boot, hash router, the step bar (guided tour) and the two small menus in the top bar.
import { h, bookHref, withIndustry } from './dom.js';
import { loadData, prefetchIndustry } from './data.js';
import { init, getState, subscribe, setTour } from './store.js';
import { openDoc } from './viewer.js';

// Scene modules load on demand: the one in the address bar first, the rest when the page is idle.
// The first-paint headings are static HTML in index.html; these modules fill the scene once the data is in.
const SCENES = [
  { id: 'signin', nav: 'Sign in', load: () => import('./scenes/signin.js') },
  { id: 'ask', nav: 'Ask', load: () => import('./scenes/ask.js') },
  { id: 'permission', nav: 'Access check', load: () => import('./scenes/permission.js') },
  { id: 'process', nav: 'Process a document', load: () => import('./scenes/process.js') },
  { id: 'audit', nav: 'Audit log', load: () => import('./scenes/audit.js') },
  { id: 'boundary', nav: 'Where data goes', load: () => import('./scenes/boundary.js') },
  { id: 'evidence', nav: 'Evidence Pack', load: () => import('./scenes/evidence.js') },
];
const modules = new Map(); // scene id -> loaded scene module
const loadScene = (entry) => entry.load().then((mod) => { modules.set(entry.id, mod.default); return mod.default; });
const stage = document.getElementById('stage');
const $ = (id) => document.getElementById(id);

let data = null;
let current = null; // { id, handle }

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
};

function sceneFrame(entry, titleText, introText) {
  const body = h('div', { class: 'scene-body' });
  // First render: keep the heading that was painted from index.html and add the body under it.
  const early = stage.querySelector(`.early[data-early="${entry.id}"]`);
  const title = early?.querySelector('.scene-title') || h('h1', { class: 'scene-title' });
  const intro = early?.querySelector('.scene-intro') || h('p', { class: 'scene-intro' });
  if (title.textContent !== titleText) title.textContent = titleText;
  if (intro.textContent !== introText) intro.textContent = introText;
  intro.hidden = !introText;
  title.id = 'scene-title';
  title.setAttribute('tabindex', '-1');
  const section = early || h('section', {}, h('header', { class: 'scene-head' }, title, intro));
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
  if (current?.handle?.dispose) current.handle.dispose();
  current = null;
  closeMenus();

  const scene = modules.get(entry.id);
  if (!scene) {
    // A scene still on its way: its name shows now and the scene fills in when ready.
    sceneFrame(entry, entry.nav, '');
    loadScene(entry).then(() => { if (data && sceneFromHash() === entry) renderScene(moveFocus); }).catch(showLoadError);
  } else {
    const { title, body } = sceneFrame(entry, scene.title(data), scene.intro(data));
    current = { id: entry.id, handle: scene.render(ctx, body) || null };
    if (moveFocus) { window.scrollTo(0, 0); title.focus({ preventScroll: true }); }
  }

  document.title = `${entry.nav} · Vardith`;
  document.documentElement.dataset.scene = entry.id;
  paintSteps();
}

function showLoadError(err) {
  console.error(err);
  stage.replaceChildren(h('p', { class: 'load-error', role: 'alert', text: `The demo could not be loaded. ${err.message}` }));
}

/* Menus: the industry picker and, on narrow screens, the step list. One open at a time; Escape or a click outside closes. */
const MENUS = [
  { button: () => $('industry-btn'), list: () => $('industries') },
  { button: () => $('steps-toggle'), list: () => $('scene-nav'), popover: true },
];
function setMenu(menu, open) {
  menu.button().setAttribute('aria-expanded', String(open));
  if (menu.popover) $('steps').classList.toggle('is-open', open);
  else menu.list().hidden = !open;
}
function closeMenus(except) {
  MENUS.forEach((menu) => { if (menu !== except && menu.button().getAttribute('aria-expanded') === 'true') setMenu(menu, false); });
}
function wireMenus() {
  MENUS.forEach((menu) => {
    menu.button().addEventListener('click', () => {
      const open = menu.button().getAttribute('aria-expanded') !== 'true';
      closeMenus(menu);
      setMenu(menu, open);
      if (open) menu.list().querySelector('a')?.focus();
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const open = MENUS.find((menu) => menu.button().getAttribute('aria-expanded') === 'true');
    if (open) { setMenu(open, false); open.button().focus(); }
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('#industry-menu, #steps')) closeMenus();
  });
}

function paintIndustries() {
  $('industries').replaceChildren(...data.industries.map((item) => h('li', {},
    h('a', { href: `${withIndustry('index.html', item.id)}#signin`, 'aria-current': item.id === data.industry.id ? 'true' : null, text: item.label || item.id }))));
  $('industry-label').textContent = data.industry.label || data.industry.id;
  $('print-link').href = withIndustry('evidence/index.html', data.industry.id);
  // Opening the picker (or pointing at it) starts fetching the other industries' files, so the switch loads from cache.
  const warmIndustries = () => data.industries.forEach((item) => { if (item.id !== data.industry.id) prefetchIndustry(item.id); });
  $('industry-btn').addEventListener('pointerenter', warmIndustries, { once: true });
  $('industry-btn').addEventListener('focus', warmIndustries, { once: true });
}

function paintPerson() {
  const user = currentUser();
  $('role-chip-label').textContent = user.role;
  $('role-chip-who').textContent = user.name;
}

function paintSteps() {
  const index = SCENES.indexOf(sceneFromHash());
  const touring = getState().tour;
  const next = SCENES[index + 1];
  document.querySelectorAll('#scene-nav a').forEach((link, i) => {
    if (i === index) link.setAttribute('aria-current', 'step'); else link.removeAttribute('aria-current');
    link.classList.toggle('is-done', i < index);
  });
  $('steps-count').textContent = `${index + 1} of ${SCENES.length}`;
  $('steps-name').textContent = SCENES[index].nav;
  $('tour-back').hidden = !touring;
  $('tour-next').hidden = !touring;
  $('tour-back').disabled = index === 0;
  $('tour-skip').replaceChildren(h('span', {}, touring ? 'Skip' : 'Restart', h('span', { class: 'tour-word', text: ' tour' })));
  $('tour-skip').setAttribute('aria-label', touring ? 'Skip tour' : 'Restart tour');
  $('tour-next-text').replaceChildren(...(next
    ? ['Next', h('span', { class: 'tour-word', text: `: ${next.nav}` })]
    : ['Finish', h('span', { class: 'tour-word', text: ' tour' })]));
}

function wireChrome() {
  $('tour-back').addEventListener('click', () => { const i = SCENES.indexOf(sceneFromHash()); if (i > 0) go(SCENES[i - 1].id); });
  $('tour-next').addEventListener('click', () => {
    const next = SCENES[SCENES.indexOf(sceneFromHash()) + 1];
    if (next) go(next.id);
    else { setTour(false); paintSteps(); $('tour-skip').focus(); }
  });
  $('tour-skip').addEventListener('click', () => {
    const restart = !getState().tour;
    setTour(restart);
    if (restart) go(SCENES[0].id); else { paintSteps(); $('tour-skip').focus(); }
  });
  document.querySelectorAll('.js-book').forEach((link) => { link.href = bookHref(); });
  wireMenus();
  window.addEventListener('hashchange', () => renderScene());
  let lastRole = getState().role;
  subscribe((state) => {
    if (state.role === lastRole) return;
    lastRole = state.role;
    paintPerson();
  });
}

Promise.all([loadData(), loadScene(sceneFromHash())]).then(([loaded]) => {
  data = loaded;
  init(data.firm.users[0].id, data.firm.users.map((user) => user.id));
  $('fixture-banner').hidden = !data.isFixture;
  paintIndustries();
  paintPerson();
  wireChrome();
  renderScene(false);
  // Load the other scenes straight after the first paint (index.html already preloads their files), so every step is instant.
  const warm = () => SCENES.filter((entry) => !modules.has(entry.id)).forEach((entry) => loadScene(entry).catch(() => {}));
  if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 300 }); else setTimeout(warm, 100);
}).catch(showLoadError);
