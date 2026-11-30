const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const icons = {
  play: svg('<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>'),
  pause: svg('<path d="M8 5v14M16 5v14" stroke-width="3"/>'),
  points: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'),
  ruler: svg('<path d="M3.5 16.5 16.5 3.5l4 4-13 13z"/><path d="m7.5 12.5 2 2M10.5 9.5l2 2M13.5 6.5l2 2"/>'),
  sliders: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
  ar: svg('<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>'),
  expand: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  shrink: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  home: svg('<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  prev: svg('<path d="m14.5 6-6 6 6 6"/>'),
  next: svg('<path d="m9.5 6 6 6-6 6"/>'),
  nozzle: svg('<path d="M5 20V8a3 3 0 0 1 3-3h4l5 4v3h-4l-2-2H9v10"/><path d="M17 9l2.5 1.5V14"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
};

const tool = (id, icon, label) =>
  `<button type="button" class="av-tool" data-tool="${id}" aria-label="${label}" title="${label}">${icons[icon]}<span>${label}</span></button>`;

export function template({ poster, title, configurator }) {
  return `
<div class="av" data-state="loading">
  <div class="av-stage"></div>
  ${poster ? `<img class="av-poster" src="${poster}" alt="" decoding="async">` : ''}
  <div class="av-layer"></div>
  ${title ? `<div class="av-title"><b>A</b><div><strong></strong><small></small></div></div>` : ''}
  <div class="av-loader" role="status">
    <div class="av-loader-mark">A</div>
    <div class="av-loader-bar"><i></i></div>
    <p>Chargement du modèle 3D…</p>
  </div>
  <p class="av-hint">Glissez pour tourner · Molette ou pincement pour zoomer · Cliquez un pistolet pour le décrocher</p>
  <p class="av-toast" role="status" aria-live="polite"></p>
  <section class="av-card" hidden aria-live="polite">
    <button type="button" class="av-icon av-card-close" aria-label="Fermer">${icons.close}</button>
    <p class="av-kicker"></p>
    <h3></h3>
    <p class="av-card-text"></p>
    <ul></ul>
    <div class="av-card-actions"></div>
    <nav class="av-card-nav">
      <button type="button" class="av-icon" data-step="-1" aria-label="Point précédent">${icons.prev}</button>
      <button type="button" class="av-icon" data-step="1" aria-label="Point suivant">${icons.next}</button>
    </nav>
  </section>
  <aside class="av-panel" hidden aria-label="Configurateur">
    <header><h3>Configurer</h3><button type="button" class="av-icon av-panel-close" aria-label="Fermer">${icons.close}</button></header>
    <div class="av-panel-body"></div>
    <footer><p class="av-summary"></p><button type="button" class="av-primary" data-quote>Demander un devis</button></footer>
  </aside>
  <nav class="av-toolbar" aria-label="Commandes de la vue 3D">
    ${tool('tour', 'play', 'Visite guidée')}
    ${tool('points', 'points', 'Points clés')}
    ${tool('dims', 'ruler', 'Cotes')}
    ${configurator ? tool('config', 'sliders', 'Configurer') : ''}
    ${tool('ar', 'ar', 'Voir chez moi')}
    ${tool('fullscreen', 'expand', 'Plein écran')}
    ${tool('reset', 'home', 'Recentrer')}
  </nav>
  <div class="av-modal" hidden role="dialog" aria-modal="true">
    <div class="av-modal-box">
      <button type="button" class="av-icon av-modal-close" aria-label="Fermer">${icons.close}</button>
      <div class="av-modal-content"></div>
    </div>
  </div>
</div>`;
}
