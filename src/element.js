import styles from './ui/styles.css?inline';
import { template } from './ui/template.js';

class AloremViewer extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      const shadow = this.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>${styles}</style>${template({ poster: this.getAttribute('poster'), title: this.hasAttribute('show-title'), configurator: !this.hasAttribute('no-configurator') })}`;
    }
    if (this.app || this.observer) return;
    if (this.getAttribute('loading') === 'eager') {
      this.start();
      return;
    }
    this.observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        this.observer.disconnect();
        this.observer = null;
        this.start();
      },
      { rootMargin: '200px' },
    );
    this.observer.observe(this);
  }

  disconnectedCallback() {
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.observer?.disconnect();
      this.observer = null;
      this.app?.dispose();
      this.app = null;
    });
  }

  async start() {
    const { App } = await import('./app.js');
    this.app = new App(this, this.shadowRoot);
    return this.app.ready;
  }

  get ready() {
    return this.app?.ready ?? new Promise((resolve) => this.addEventListener('alorem-ready', () => resolve(this.app), { once: true }));
  }
}

if (!customElements.get('alorem-viewer')) customElements.define('alorem-viewer', AloremViewer);
