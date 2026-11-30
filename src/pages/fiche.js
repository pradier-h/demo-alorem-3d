const viewer = document.querySelector('alorem-viewer');
const form = document.querySelector('.quote-form');
const summary = (key) => document.querySelector(`[data-summary="${key}"]`);
const ACTIONS = 'button[data-hotspot], button[data-option], button[data-dims], button[data-configure], button[data-view], button[data-tour]';
let hinted = null;

function showViewer() {
  const { top, bottom } = viewer.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) viewer.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function run(button) {
  const app = await viewer.ready;
  const { hotspot, option, view } = button.dataset;
  showViewer();
  if ('configure' in button.dataset) {
    app.togglePanel(true);
    return;
  }
  if (option) {
    const on = !app.state.options[option];
    app.applyState({ options: { [option]: on } });
    if (on && hotspot) app.select(hotspot);
    return;
  }
  if (hotspot) app.select(hotspot);
  if ('dims' in button.dataset) app.toggleDims(true);
  if (view) app.reset();
  if ('tour' in button.dataset) app.startTour();
}

async function hint(id) {
  if (id === hinted) return;
  hinted = id;
  (await viewer.ready).hint(id);
}

document.addEventListener('click', (event) => {
  const button = event.target.closest(ACTIONS);
  if (button) run(button);
});

for (const type of ['pointerover', 'focusin']) {
  document.addEventListener(type, (event) => hint(event.target.closest?.('[data-hotspot]')?.dataset.hotspot ?? null));
}

viewer.addEventListener('alorem-hotspot', ({ detail }) => {
  for (const button of document.querySelectorAll('[data-hotspot]')) button.classList.toggle('is-active', button.dataset.hotspot === detail.id);
});

viewer.addEventListener('alorem-config', async ({ detail }) => {
  summary('nozzles').textContent = String(detail.state.nozzles);
  summary('fuels').textContent = detail.fuels.join(', ');
  summary('colors').textContent = `${detail.body} · bandeau ${detail.band}`;
  summary('options').textContent = detail.options.join(' · ') || 'Aucune';
  form.elements.configuration.value = detail.text;
  for (const button of document.querySelectorAll('[data-option]')) {
    const on = Boolean(detail.state.options[button.dataset.option]);
    button.setAttribute('aria-pressed', String(on));
    button.querySelector('em').textContent = on ? 'Ajoutée' : 'Ajouter';
  }
  const app = await viewer.ready;
  for (const button of document.querySelectorAll('[data-hotspot]:not([data-option])')) {
    const item = app.hotspotById[button.dataset.hotspot];
    const available = app.hotspots.available(item);
    button.disabled = !available;
    button.title = available ? 'Voir en 3D' : `Visible avec ${item.minNozzles} pistolets`;
  }
});

viewer.addEventListener('alorem-quote', (event) => {
  event.preventDefault();
  form.elements.configuration.value = event.detail.text;
  document.getElementById('devis').scrollIntoView({ behavior: 'smooth' });
  form.elements.nom.focus({ preventScroll: true });
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  form.querySelector('.form-note').textContent = 'Démo : la demande n’est pas envoyée. En production, elle partirait vers le formulaire de devis Alorem.';
});
