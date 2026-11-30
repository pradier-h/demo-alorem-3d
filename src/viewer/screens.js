import * as THREE from 'three';

const FONT = 'Ubuntu, "Segoe UI", Roboto, Arial, sans-serif';
const SEGMENTS = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '',
};
const LCD_ON = '#0f231a';
const LCD_OFF = 'rgba(15, 35, 26, 0.075)';

function canvasTexture(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.flipY = false;
  return { canvas, ctx: canvas.getContext('2d'), texture };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function segmentPath(ctx, x0, y0, x1, y1, t) {
  const horizontal = y0 === y1;
  const g = t * 0.18;
  ctx.beginPath();
  if (horizontal) {
    ctx.moveTo(x0 + g, y0);
    ctx.lineTo(x0 + g + t / 2, y0 - t / 2);
    ctx.lineTo(x1 - g - t / 2, y0 - t / 2);
    ctx.lineTo(x1 - g, y0);
    ctx.lineTo(x1 - g - t / 2, y0 + t / 2);
    ctx.lineTo(x0 + g + t / 2, y0 + t / 2);
  } else {
    ctx.moveTo(x0, y0 + g);
    ctx.lineTo(x0 + t / 2, y0 + g + t / 2);
    ctx.lineTo(x0 + t / 2, y1 - g - t / 2);
    ctx.lineTo(x0, y1 - g);
    ctx.lineTo(x0 - t / 2, y1 - g - t / 2);
    ctx.lineTo(x0 - t / 2, y0 + g + t / 2);
  }
  ctx.closePath();
}

function drawDigit(ctx, char, x, y, h, dot) {
  const w = h * 0.52;
  const t = h * 0.12;
  const on = SEGMENTS[char] ?? '';
  const segs = {
    a: [x + t / 2, y + t / 2, x + w - t / 2, y + t / 2],
    g: [x + t / 2, y + h / 2, x + w - t / 2, y + h / 2],
    d: [x + t / 2, y + h - t / 2, x + w - t / 2, y + h - t / 2],
    f: [x + t / 2, y + t / 2, x + t / 2, y + h / 2],
    b: [x + w - t / 2, y + t / 2, x + w - t / 2, y + h / 2],
    e: [x + t / 2, y + h / 2, x + t / 2, y + h - t / 2],
    c: [x + w - t / 2, y + h / 2, x + w - t / 2, y + h - t / 2],
  };
  for (const [name, [x0, y0, x1, y1]] of Object.entries(segs)) {
    segmentPath(ctx, x0, y0, x1, y1, t);
    ctx.fillStyle = on.includes(name) ? LCD_ON : LCD_OFF;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x + w + h * 0.09, y + h - t / 2, t * 0.6, 0, Math.PI * 2);
  ctx.fillStyle = dot ? LCD_ON : LCD_OFF;
  ctx.fill();
}

function drawNumber(ctx, value, decimals, cells, right, top, h) {
  const raw = value.toFixed(decimals).replace('.', '').replace(/^0+/, '').padStart(decimals + 1, '0');
  const digits = raw.padStart(cells, ' ').slice(-cells);
  const pitch = h * 0.74;
  ctx.save();
  ctx.transform(1, 0, -0.08, 1, top * 0.08, 0);
  [...digits].forEach((char, i) => {
    const fromRight = cells - 1 - i;
    drawDigit(ctx, char, right - (cells - i) * pitch, top, h, fromRight === decimals && decimals > 0);
  });
  ctx.restore();
}

export class LcdScreen {
  constructor() {
    Object.assign(this, canvasTexture(1024, 576));
    this.state = { fuel: null, volume: 0, amount: 0, status: 'idle' };
    this.draw();
  }

  set(patch) {
    Object.assign(this.state, patch);
    this.draw();
  }

  draw() {
    const { ctx, canvas } = this;
    const { width: W, height: H } = canvas;
    const { fuel, volume, amount, status } = this.state;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#dcebdf');
    bg.addColorStop(1, '#bfd5c6');
    ctx.fillStyle = '#0a0c0b';
    ctx.fillRect(0, 0, W, H);
    roundRect(ctx, 10, 10, W - 20, H - 20, 26);
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.textBaseline = 'middle';
    if (fuel) {
      roundRect(ctx, 40, 30, 300, 66, 33);
      ctx.fillStyle = fuel.color;
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `700 38px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(fuel.label.toUpperCase(), 190, 64);
    } else {
      ctx.fillStyle = LCD_ON;
      ctx.font = `700 40px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('ALOREM', 44, 64);
    }
    const statusText = { idle: 'DÉCROCHEZ UN PISTOLET', ready: 'PRÊT', dispensing: 'DISTRIBUTION', done: 'MERCI' }[status];
    ctx.fillStyle = LCD_ON;
    ctx.font = `700 30px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(statusText, W - 44, 64);
    if (status === 'dispensing') {
      ctx.beginPath();
      ctx.arc(W - 44 - ctx.measureText(statusText).width - 26, 64, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#c0392b';
      ctx.fill();
    }

    const rows = [
      { label: 'MONTANT', unit: '€', value: amount, decimals: 2, cells: 6, top: 118, h: 160 },
      { label: 'VOLUME', unit: 'L', value: volume, decimals: 2, cells: 6, top: 318, h: 104 },
      { label: 'PRIX / L', unit: '€', value: fuel?.price ?? 0, decimals: 3, cells: 4, top: 458, h: 74 },
    ];
    for (const row of rows) {
      ctx.textAlign = 'left';
      ctx.fillStyle = LCD_ON;
      ctx.font = `700 30px ${FONT}`;
      ctx.fillText(row.label, 44, row.top + 22);
      ctx.font = `500 ${Math.round(row.h * 0.42)}px ${FONT}`;
      ctx.fillText(row.unit, 44, row.top + row.h * 0.68);
      drawNumber(ctx, row.value, row.decimals, row.cells, W - 70, row.top, row.h);
    }
    ctx.fillStyle = 'rgba(15, 35, 26, 0.25)';
    ctx.fillRect(40, 300, W - 80, 3);
    ctx.fillRect(40, 440, W - 80, 3);
    this.texture.needsUpdate = true;
  }
}

export function fuelLabel(fuel) {
  const { canvas, ctx, texture } = canvasTexture(360, 504);
  const W = canvas.width;
  const H = canvas.height;
  ctx.fillStyle = '#d9dbdd';
  ctx.fillRect(0, 0, W, H);
  roundRect(ctx, 6, 6, W - 12, H - 12, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = W / 2;
  const cy = 170;
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#111';
  ctx.fillStyle = '#111';
  if (fuel.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(cx, cy, 112, 0, Math.PI * 2);
    ctx.stroke();
  } else if (fuel.shape === 'square') {
    ctx.strokeRect(cx - 106, cy - 106, 212, 212);
  } else {
    roundRect(ctx, 30, cy - 70, W - 60, 140, 24);
    ctx.fillStyle = fuel.color;
    ctx.fill();
    ctx.fillStyle = '#fff';
  }
  const size = fuel.code.length > 3 ? 64 : 92;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.fillText(fuel.code, cx, cy + 4);

  ctx.fillStyle = '#1b1c1e';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText(fuel.label, cx, 330);

  roundRect(ctx, 6, 380, W - 12, H - 386, [0, 0, 22, 22]);
  ctx.fillStyle = fuel.color;
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `700 62px ${FONT}`;
  ctx.fillText(fuel.price.toFixed(3).replace('.', ','), cx - 22, 438);
  ctx.font = `500 30px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('€/L', cx + 78, 446);
  texture.needsUpdate = true;
  return texture;
}
