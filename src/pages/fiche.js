const viewer = document.querySelector('alorem-viewer');
const configurator = document.querySelector('.configurator');
const form = document.querySelector('.quote-form');
const ACTIONS = 'button[data-hotspot], button[data-option], button[data-dims], button[data-configure], button[data-view], button[data-tour]';
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
let hinted = null;

function showViewer() {
  const { top, bottom } = viewer.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) viewer.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function showConfigurator() {
  const section = document.getElementById('configurer');
  section.scrollIntoView({ behavior: 'smooth', block: 'center' });
  section.classList.remove('is-flash');
  requestAnimationFrame(() => section.classList.add('is-flash'));
}

function optionHotspot(app, option) {
  return app.config.hotspots.find((h) => h.requires === option)?.id;
}

function buildConfigurator(app) {
  const { config } = app;
  const nozzles = [1, 2, 3];
  const swatch = (group, color) =>
    `<button type="button" class="swatch${color.metal ? ' is-metal' : ''}" data-${group}="${color.id}" style="--c:${color.hex}" title="${escapeHtml(color.label)}" aria-label="${escapeHtml(color.label)}"></button>`;
  configurator.innerHTML = `
    <fieldset>
      <legend>Nombre de pistolets</legend>
      <div class="seg">${nozzles.map((n) => `<button type="button" data-nozzles="${n}">${n}</button>`).join('')}</div>
    </fieldset>
    <fieldset>
      <legend>Produit par pistolet</legend>
      ${nozzles
        .map(
          (i) => `<label class="cfg-row" data-fuel-row="${i}"><span><i class="dot"></i>Pistolet ${i}</span>
            <select data-fuel="${i}">${config.fuels.map((f) => `<option value="${f.id}">${escapeHtml(f.label)}</option>`).join('')}</select></label>`,
        )
        .join('')}
    </fieldset>
    <div class="cfg-colors">
      <fieldset><legend>Carrosserie <b data-label="body"></b></legend><div class="swatches">${config.bodyColors.map((c) => swatch('body', c)).join('')}</div></fieldset>
      <fieldset><legend>Bandeau <b data-label="band"></b></legend><div class="swatches">${config.bandColors.map((c) => swatch('band', c)).join('')}</div></fieldset>
    </div>
    <fieldset>
      <legend>Options</legend>
      ${config.options
        .map((o) => `<label class="switch"><input type="checkbox" data-cfg-option="${o.id}"><i></i><span>${escapeHtml(o.label)}</span></label>`)
        .join('')}
    </fieldset>`;
  configurator.setAttribute('aria-busy', 'false');

  configurator.addEventListener('click', (event) => {
    const { nozzles: count, body, band } = event.target.closest('button')?.dataset ?? {};
    if (count) {
      app.applyState({ nozzles: Number(count) });
      app.view('pistolets');
    }
    if (body || band) {
      app.applyState(body ? { body } : { band });
      app.view('home');
    }
  });
  configurator.addEventListener('change', (event) => {
    const { fuel, cfgOption } = event.target.dataset;
    if (fuel) {
      const fuels = [...app.state.fuels];
      fuels[Number(fuel) - 1] = event.target.value;
      app.applyState({ fuels });
      app.view('pistolets');
    }
    if (cfgOption) {
      app.applyState({ options: { [cfgOption]: event.target.checked } });
      const hotspot = optionHotspot(app, cfgOption);
      if (event.target.checked && hotspot) app.select(hotspot);
    }
  });
  syncConfigurator(app, app.state);
}

function syncConfigurator(app, state) {
  if (configurator.getAttribute('aria-busy') !== 'false') return;
  const { config } = app;
  for (const b of configurator.querySelectorAll('[data-nozzles]')) b.setAttribute('aria-pressed', String(Number(b.dataset.nozzles) === state.nozzles));
  for (const b of configurator.querySelectorAll('[data-body]')) b.setAttribute('aria-pressed', String(b.dataset.body === state.body));
  for (const b of configurator.querySelectorAll('[data-band]')) b.setAttribute('aria-pressed', String(b.dataset.band === state.band));
  for (const row of configurator.querySelectorAll('[data-fuel-row]')) {
    const i = Number(row.dataset.fuelRow);
    const fuel = config.fuels.find((f) => f.id === state.fuels[i - 1]);
    row.hidden = i > state.nozzles;
    row.querySelector('select').value = fuel.id;
    row.querySelector('.dot').style.background = fuel.color;
  }
  for (const input of configurator.querySelectorAll('[data-cfg-option]')) input.checked = Boolean(state.options[input.dataset.cfgOption]);
  configurator.querySelector('[data-label="body"]').textContent = config.bodyColors.find((c) => c.id === state.body).label;
  configurator.querySelector('[data-label="band"]').textContent = config.bandColors.find((c) => c.id === state.band).label;
}

async function run(button) {
  if ('configure' in button.dataset) {
    showConfigurator();
    return;
  }
  const app = await viewer.ready;
  const { hotspot, option, view } = button.dataset;
  showViewer();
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
  form.elements.configuration.value = detail.text;
  for (const button of document.querySelectorAll('[data-option]')) {
    const on = Boolean(detail.state.options[button.dataset.option]);
    button.setAttribute('aria-pressed', String(on));
    button.querySelector('em').textContent = on ? 'Ajoutée' : 'Ajouter';
  }
  const app = await viewer.ready;
  syncConfigurator(app, detail.state);
  for (const button of document.querySelectorAll('[data-hotspot]:not([data-option])')) {
    const item = app.hotspotById[button.dataset.hotspot];
    const available = app.hotspots.available(item);
    button.disabled = !available;
    button.title = available ? 'Voir en 3D' : `Visible avec ${item.minNozzles} pistolets`;
  }
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  form.querySelector('.form-note').textContent = 'Démo : la demande n’est pas envoyée. En production, elle partirait vers le formulaire de devis Alorem.';
});

customElements.whenDefined('alorem-viewer').then(() => viewer.ready).then(buildConfigurator);
