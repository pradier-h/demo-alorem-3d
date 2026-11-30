import { arMode, openQuickLook, qrSvg, startWebXR } from './viewer/ar.js';
import { Dimensions } from './viewer/dimensions.js';
import { Hotspots } from './viewer/hotspots.js';
import { Nozzles } from './viewer/nozzles.js';
import { loadProduct, NOZZLES } from './viewer/product.js';
import { Stage } from './viewer/stage.js';
import { icons } from './ui/template.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
const NARROW = 600;
const TOUR_PAUSE = 5200;

export class App {
  constructor(host, shadow) {
    this.host = host;
    this.$ = (selector) => shadow.querySelector(selector);
    this.el = this.$('.av');
    this.timers = {};
    this.ready = this.init().catch((error) => {
      this.fail(error);
      throw error;
    });
  }

  async init() {
    const configUrl = new URL(this.host.getAttribute('config'), document.baseURI);
    const response = await fetch(configUrl);
    if (!response.ok) throw new Error(`Configuration introuvable (${response.status}) : ${configUrl}`);
    const config = (this.config = await response.json());
    this.fuels = Object.fromEntries(config.fuels.map((f) => [f.id, f]));
    this.hotspotById = Object.fromEntries(config.hotspots.map((h) => [h.id, h]));

    const stage = (this.stage = new Stage(this.$('.av-stage')));
    stage.camera.fov = config.camera.fov;
    stage.camera.updateProjectionMatrix();
    stage.onInteract = () => this.onInteract();

    const product = (this.product = await loadProduct(new URL(config.model, configUrl).href, (p) => this.progress(p)));
    stage.world.add(product.root);
    const layer = this.$('.av-layer');
    this.nozzles = new Nozzles(stage, product, { hose: config.hose, onChange: (event) => this.onNozzle(event) });
    this.hotspots = new Hotspots(stage, product.root, layer, config.hotspots, (id) => this.select(id));
    const accent = getComputedStyle(this.host).getPropertyValue('--av-accent').trim() || '#ea2f2c';
    this.dimensions = new Dimensions(stage, product.root, layer, config.dimensions, accent);
    stage.onResize = (width, height) => this.dimensions.resize(width, height);
    this.dimensions.resize(stage.size.width, stage.size.height);

    this.state = structuredClone(config.defaults);
    this.pointsOn = true;
    this.appliedFuels = {};
    this.buildPanel();
    this.bindUi();
    this.applyState({});
    this.fillTitle();
    if (window.matchMedia('(pointer: coarse)').matches) {
      this.$('.av-hint').textContent = 'Glissez pour tourner · Pincez pour zoomer · Touchez un pistolet';
    }

    stage.jumpTo(config.camera.intro);
    stage.invalidate();
    requestAnimationFrame(() => {
      this.el.dataset.state = 'ready';
      stage.flyTo(config.camera.home, 2.6);
    });
    this.arMode = await arMode();
    this.emit('alorem-ready', { ref: config.product.ref });
    return this;
  }

  progress(ratio) {
    const pct = Math.round(ratio * 100);
    this.$('.av-loader-bar i').style.width = `${pct}%`;
    this.$('.av-loader p').textContent = `Chargement du modèle 3D… ${pct} %`;
  }

  fail(error) {
    console.error(error);
    this.el.dataset.state = 'error';
    this.$('.av-loader p').textContent = "La vue 3D n'a pas pu s'afficher sur cet appareil.";
  }

  fillTitle() {
    const title = this.$('.av-title');
    if (!title) return;
    title.querySelector('strong').textContent = this.config.product.name;
    title.querySelector('small').textContent = `${this.config.product.ref} · ${this.config.product.tagline}`;
  }

  emit(name, detail, cancelable = false) {
    return this.host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true, cancelable }));
  }

  applyState(patch) {
    const state = (this.state = { ...this.state, ...patch, options: { ...this.state.options, ...patch.options } });
    const { product, nozzles, config } = this;
    product.setNozzleCount(state.nozzles);
    nozzles.setCount(state.nozzles);
    const fuels = {};
    for (const i of NOZZLES) {
      fuels[i] = this.fuels[state.fuels[i - 1]];
      if (this.appliedFuels[i] !== fuels[i]) product.setFuel(i, fuels[i]);
    }
    this.appliedFuels = fuels;
    nozzles.setFuels(fuels);
    product.setBody(config.bodyColors.find((c) => c.id === state.body));
    product.setBand(config.bandColors.find((c) => c.id === state.band));
    for (const option of config.options) product.setOption(option.id, Boolean(state.options[option.id]));
    nozzles.setFlow(config.flow[state.options.debit80 ? '80' : '40'].litresPerSecond);
    this.hotspots.setState(state);
    if (this.current && !this.hotspots.available(this.hotspotById[this.current])) this.closeCard();
    this.stage.shadow.dirty = true;
    this.stage.invalidate();
    this.syncPanel();
    this.emit('alorem-config', this.summary());
  }

  summary() {
    const { config, state } = this;
    const fuels = state.fuels.slice(0, state.nozzles).map((id) => this.fuels[id].label);
    const body = config.bodyColors.find((c) => c.id === state.body).label;
    const band = config.bandColors.find((c) => c.id === state.band).label;
    const options = config.options.filter((o) => state.options[o.id]).map((o) => o.label);
    const text = [
      `${config.product.name} (${config.product.ref})`,
      `${state.nozzles} pistolet${state.nozzles > 1 ? 's' : ''} : ${fuels.join(', ')}`,
      `Carrosserie : ${body} · Bandeau : ${band}`,
      `Options : ${options.join(', ') || 'aucune'}`,
    ].join('\n');
    return { ref: config.product.ref, state: structuredClone(state), fuels, body, band, options, text };
  }

  buildPanel() {
    const { config } = this;
    const swatch = (group, color) =>
      `<button type="button" class="av-swatch${color.metal ? ' is-metal' : ''}" data-${group}="${color.id}" style="--c:${color.hex}" title="${escapeHtml(color.label)}" aria-label="${escapeHtml(color.label)}"></button>`;
    const body = this.$('.av-panel-body');
    body.innerHTML = `
      <fieldset><legend>Nombre de pistolets</legend>
        <div class="av-seg">${NOZZLES.map((n) => `<button type="button" data-nozzles="${n}">${n}</button>`).join('')}</div>
      </fieldset>
      <fieldset><legend>Produit par pistolet</legend>
        ${NOZZLES.map(
          (i) => `<label class="av-row" data-fuel-row="${i}"><span><i class="av-dot"></i>Pistolet ${i}</span>
            <select data-fuel="${i}">${config.fuels.map((f) => `<option value="${f.id}">${escapeHtml(f.label)}</option>`).join('')}</select></label>`,
        ).join('')}
      </fieldset>
      <fieldset><legend>Carrosserie</legend><div class="av-swatches">${config.bodyColors.map((c) => swatch('body', c)).join('')}</div><p class="av-swatch-label" data-label="body"></p></fieldset>
      <fieldset><legend>Bandeau</legend><div class="av-swatches">${config.bandColors.map((c) => swatch('band', c)).join('')}</div><p class="av-swatch-label" data-label="band"></p></fieldset>
      <fieldset><legend>Options</legend>
        ${config.options.map((o) => `<label class="av-switch"><input type="checkbox" data-option="${o.id}"><i></i><span>${escapeHtml(o.label)}</span></label>`).join('')}
      </fieldset>`;
    body.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const { nozzles, body: bodyColor, band } = button.dataset;
      if (nozzles) this.applyState({ nozzles: Number(nozzles) });
      if (bodyColor) this.applyState({ body: bodyColor });
      if (band) this.applyState({ band });
    });
    body.addEventListener('change', (event) => {
      const { fuel, option } = event.target.dataset;
      if (fuel) {
        const fuels = [...this.state.fuels];
        fuels[Number(fuel) - 1] = event.target.value;
        this.applyState({ fuels });
      }
      if (option) this.applyState({ options: { [option]: event.target.checked } });
    });
  }

  syncPanel() {
    const { state, config } = this;
    const panel = this.$('.av-panel');
    for (const b of panel.querySelectorAll('[data-nozzles]')) b.setAttribute('aria-pressed', String(Number(b.dataset.nozzles) === state.nozzles));
    for (const b of panel.querySelectorAll('[data-body]')) b.setAttribute('aria-pressed', String(b.dataset.body === state.body));
    for (const b of panel.querySelectorAll('[data-band]')) b.setAttribute('aria-pressed', String(b.dataset.band === state.band));
    for (const i of NOZZLES) {
      panel.querySelector(`[data-fuel-row="${i}"]`).hidden = i > state.nozzles;
      panel.querySelector(`[data-fuel="${i}"]`).value = state.fuels[i - 1];
      panel.querySelector(`[data-fuel-row="${i}"] .av-dot`).style.background = this.fuels[state.fuels[i - 1]].color;
    }
    for (const input of panel.querySelectorAll('[data-option]')) input.checked = Boolean(state.options[input.dataset.option]);
    panel.querySelector('[data-label="body"]').textContent = config.bodyColors.find((c) => c.id === state.body).label;
    panel.querySelector('[data-label="band"]').textContent = config.bandColors.find((c) => c.id === state.band).label;
    const { fuels } = this.summary();
    panel.querySelector('.av-summary').textContent = `${state.nozzles} pistolet${state.nozzles > 1 ? 's' : ''} · ${fuels.join(', ')}`;
  }

  bindUi() {
    this.$('.av-toolbar').addEventListener('click', (event) => {
      const tool = event.target.closest('[data-tool]')?.dataset.tool;
      const actions = {
        tour: () => (this.touring ? this.stopTour() : this.startTour()),
        points: () => this.togglePoints(),
        dims: () => this.toggleDims(),
        config: () => this.togglePanel(),
        ar: () => this.openAR(),
        fullscreen: () => this.toggleFullscreen(),
        reset: () => this.reset(),
      };
      actions[tool]?.();
    });
    this.$('.av-card-close').addEventListener('click', () => this.closeCard());
    this.$('.av-card-nav').addEventListener('click', (event) => {
      const step = Number(event.target.closest('[data-step]')?.dataset.step);
      if (step) this.step(step);
    });
    this.$('.av-card-actions').addEventListener('click', (event) => {
      const nozzle = Number(event.target.closest('[data-lift]')?.dataset.lift);
      if (nozzle) this.nozzles.toggle(nozzle);
    });
    this.$('.av-panel-close').addEventListener('click', () => this.togglePanel(false));
    this.$('[data-quote]').addEventListener('click', () => this.quote());
    this.$('.av-modal').addEventListener('click', (event) => {
      if (event.target.closest('.av-modal-close') || event.target === event.currentTarget) this.closeModal();
      if (event.target.closest('[data-copy]')) this.copySummary(event.target.closest('[data-copy]'));
    });
    this.el.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!this.$('.av-modal').hidden) this.closeModal();
      else if (!this.$('.av-card').hidden) this.closeCard();
      else this.togglePanel(false);
    });
    document.addEventListener('fullscreenchange', () => this.syncFullscreen());
  }

  setTool(tool, pressed, icon, label) {
    const button = this.$(`[data-tool="${tool}"]`);
    if (!button) return;
    button.setAttribute('aria-pressed', String(pressed));
    if (icon) button.querySelector('svg').outerHTML = icons[icon];
    if (label) {
      button.querySelector('span').textContent = label;
      button.setAttribute('aria-label', label);
      button.title = label;
    }
  }

  availableHotspots() {
    return this.config.hotspots.filter((h) => this.hotspots.available(h));
  }

  select(id) {
    const item = this.hotspotById[id];
    if (!item || !this.hotspots.available(item)) return Promise.resolve(false);
    this.current = id;
    this.hotspots.select(id);
    const list = this.availableHotspots();
    const card = this.$('.av-card');
    card.querySelector('.av-kicker').textContent = `Point clé ${list.indexOf(item) + 1} / ${list.length}`;
    card.querySelector('h3').textContent = item.title;
    card.querySelector('.av-card-text').textContent = item.text;
    card.querySelector('ul').innerHTML = (item.specs ?? []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');
    card.querySelector('.av-card-actions').innerHTML = item.action
      ? `<button type="button" class="av-secondary" data-lift="${item.action.nozzle}">${icons.nozzle}<span>${escapeHtml(this.liftLabel(item.action))}</span></button>`
      : '';
    card.hidden = false;
    this.emit('alorem-hotspot', { id });
    if (this.isNarrow) this.togglePanel(false);
    this.updateInset();
    if (this.dimensions.visible) this.toggleDims(false);
    return this.stage.flyTo(item.view);
  }

  view(name) {
    const target = this.hotspotById[name]?.view ?? this.config.camera[name];
    this.closeCard();
    if (this.dimensions.visible) this.toggleDims(false);
    return this.stage.flyTo(target);
  }

  liftLabel(action) {
    return this.nozzles.active?.i === action.nozzle ? 'Raccrocher le pistolet' : action.label;
  }

  step(direction) {
    const list = this.availableHotspots();
    const index = list.findIndex((h) => h.id === this.current);
    this.select(list[(index + direction + list.length) % list.length].id);
  }

  closeCard() {
    this.$('.av-card').hidden = true;
    this.hotspots.select(null);
    if (this.current) this.emit('alorem-hotspot', { id: null });
    this.current = null;
    this.updateInset();
  }

  updateInset() {
    const card = this.$('.av-card');
    const panel = this.$('.av-panel');
    if (this.isNarrow) {
      const sheet = [card, panel].find((el) => !el.hidden);
      this.stage.setInset({ bottom: sheet ? sheet.offsetHeight + 64 : 0 });
    } else {
      this.stage.setInset({ left: card.hidden ? 0 : card.offsetWidth + 16, right: panel.hidden ? 0 : panel.offsetWidth + 16 });
    }
  }

  hint(id) {
    this.hotspots.hint(id);
  }

  get isNarrow() {
    return this.stage.size.width < NARROW;
  }

  togglePoints(on = !this.pointsOn) {
    this.pointsOn = on;
    this.hotspots.setEnabled(on && !this.dimensions.visible);
    this.setTool('points', on);
    if (!on) this.closeCard();
  }

  toggleDims(on = !this.dimensions.visible) {
    this.dimensions.setVisible(on);
    this.hotspots.setEnabled(this.pointsOn && !on);
    this.setTool('dims', on);
    if (on) {
      this.closeCard();
      this.stage.flyTo(this.config.camera.dimensions);
    }
  }

  togglePanel(on = this.$('.av-panel').hidden) {
    const panel = this.$('.av-panel');
    if (panel.hidden !== on) return;
    panel.hidden = !on;
    this.setTool('config', on);
    if (on && this.isNarrow) this.closeCard();
    this.updateInset();
  }

  async startTour() {
    const token = (this.touring = Symbol('tour'));
    this.setTool('tour', true, 'pause', 'Arrêter la visite');
    this.togglePanel(false);
    this.stage.autoRotateAllowed = false;
    const alive = () => this.touring === token;
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    for (const id of this.config.tour) {
      const item = this.hotspotById[id];
      if (!alive()) break;
      if (!this.hotspots.available(item)) continue;
      const arrived = await this.select(id);
      if (!arrived || !alive()) break;
      if (item.action?.type === 'lift') {
        await pause(700);
        if (!alive()) break;
        this.nozzles.lift(item.action.nozzle);
        await pause(TOUR_PAUSE + 1200);
        if (!alive()) break;
        this.nozzles.hang();
        await pause(1500);
      } else {
        await pause(TOUR_PAUSE);
      }
    }
    if (alive()) {
      this.closeCard();
      await this.stage.flyTo(this.config.camera.home, 2);
      this.stopTour();
    }
  }

  stopTour() {
    if (!this.touring) return;
    this.touring = null;
    this.stage.autoRotateAllowed = true;
    this.setTool('tour', false, 'play', 'Visite guidée');
  }

  onInteract() {
    this.el.classList.add('has-interacted');
    this.stopTour();
  }

  onNozzle(event) {
    const action = this.current && this.hotspotById[this.current].action;
    if (action) {
      const label = this.$('[data-lift] span');
      if (label) label.textContent = event.type === 'lift' && event.nozzle === action.nozzle ? 'Raccrocher le pistolet' : action.label;
    }
    if (event.type === 'lift') this.toast('Pistolet décroché : faites-le glisser, cliquez dessus pour le raccrocher.', 4200);
    if (event.type === 'hang' && event.volume > 0.05) {
      const volume = event.volume.toFixed(2).replace('.', ',');
      const amount = event.amount.toFixed(2).replace('.', ',');
      this.toast(`Distribution terminée : ${volume} L · ${amount} €`, 3600);
    }
    this.emit('alorem-nozzle', event);
  }

  toast(message, duration = 3200) {
    const toast = this.$('.av-toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(this.timers.toast);
    this.timers.toast = setTimeout(() => toast.classList.remove('is-visible'), duration);
  }

  showModal(html) {
    this.$('.av-modal-content').innerHTML = html;
    this.$('.av-modal').hidden = false;
    this.$('.av-modal-close').focus();
  }

  closeModal() {
    this.$('.av-modal').hidden = true;
  }

  quote() {
    const detail = this.summary();
    if (!this.emit('alorem-quote', detail, true)) return;
    this.showModal(`
      <h3>Votre configuration</h3>
      <pre>${escapeHtml(detail.text)}</pre>
      <p>Joignez ce récapitulatif à votre demande de devis.</p>
      <button type="button" class="av-primary" data-copy>${icons.copy}<span>Copier le récapitulatif</span></button>`);
  }

  async copySummary(button) {
    await navigator.clipboard.writeText(this.summary().text);
    button.querySelector('span').textContent = 'Copié';
  }

  async openAR() {
    this.stopTour();
    this.nozzles.hang();
    if (this.arMode === 'quicklook') {
      this.toast('Préparation de la réalité augmentée…');
      await openQuickLook(this.product.root);
      return;
    }
    if (this.arMode === 'webxr') {
      this.closeCard();
      this.togglePanel(false);
      await startWebXR(this.stage, { onExit: () => this.stage.jumpTo(this.config.camera.home) });
      return;
    }
    const url = this.host.getAttribute('ar-url') || window.location.href;
    this.showModal(`
      <h3>Voir le distributeur chez vous</h3>
      <div class="av-qr">${await qrSvg(url)}</div>
      <p>Scannez ce code avec votre téléphone, puis touchez « Voir chez moi » : le distributeur apparaît à l'échelle 1 dans votre atelier ou sur votre aire de distribution.</p>
      <p class="av-muted">iPhone et iPad (Safari), smartphones Android compatibles ARCore (Chrome).</p>`);
  }

  toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (this.host.hasAttribute('data-fullscreen')) {
      this.host.removeAttribute('data-fullscreen');
      this.syncFullscreen();
    } else if (this.host.requestFullscreen && document.fullscreenEnabled) {
      this.host.requestFullscreen();
    } else {
      this.host.setAttribute('data-fullscreen', '');
      this.syncFullscreen();
    }
  }

  syncFullscreen() {
    const on = document.fullscreenElement === this.host || this.host.hasAttribute('data-fullscreen');
    this.setTool('fullscreen', on, on ? 'shrink' : 'expand', on ? 'Quitter le plein écran' : 'Plein écran');
  }

  reset() {
    this.stopTour();
    this.closeCard();
    this.nozzles.hang();
    this.toggleDims(false);
    this.stage.flyTo(this.config.camera.home);
  }

  dispose() {
    this.stopTour();
    Object.values(this.timers).forEach(clearTimeout);
    this.stage?.dispose();
  }
}
