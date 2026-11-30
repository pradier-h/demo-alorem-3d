const viewer = document.querySelector('alorem-viewer');
const form = document.querySelector('.quote-form');
const summary = (key) => document.querySelector(`[data-summary="${key}"]`);
const withApp = async (action) => action(await viewer.ready);

viewer.addEventListener('alorem-config', ({ detail }) => {
  summary('nozzles').textContent = String(detail.state.nozzles);
  summary('fuels').textContent = detail.fuels.join(', ');
  summary('colors').textContent = `${detail.body} · bandeau ${detail.band}`;
  summary('options').textContent = detail.options.join(' · ') || 'Aucune';
  form.elements.configuration.value = detail.text;
});

viewer.addEventListener('alorem-quote', (event) => {
  event.preventDefault();
  form.elements.configuration.value = event.detail.text;
  document.getElementById('devis').scrollIntoView({ behavior: 'smooth' });
  form.elements.nom.focus({ preventScroll: true });
});

document.querySelector('.views').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { view, select } = button.dataset;
  withApp((app) => {
    if (view) app.reset();
    if (select) app.select(select);
    if ('dims' in button.dataset) app.toggleDims(true);
    if ('tour' in button.dataset) app.startTour();
  });
});

for (const button of document.querySelectorAll('[data-configure]')) {
  button.addEventListener('click', () => {
    viewer.scrollIntoView({ behavior: 'smooth', block: 'center' });
    withApp((app) => app.togglePanel(true));
  });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  form.querySelector('.form-note').textContent = 'Démo : la demande n’est pas envoyée. En production, elle partirait vers le formulaire de devis Alorem.';
});
