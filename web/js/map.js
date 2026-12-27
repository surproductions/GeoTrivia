// A pan-and-zoom SVG map. Countries too small to hit at the current zoom get a dot.
class MapView {
  constructor(host, { still = false, onTap } = {}) {
    this.host = host; this.still = still; this.onTap = onTap;
    host.innerHTML = '<svg class="map"><g></g></svg>';
    this.svg = host.firstChild; this.g = this.svg.firstChild;
    this.ro = new ResizeObserver(() => this.data && this.resize()); this.ro.observe(host);
    if (!still) this.bind();
  }
  load(region) {
    const d = this.data = window.GEO_MAPS[region];
    this.items = new Map();
    this.g.innerHTML = `<path class="rest" d="${d.land}"/>` + d.items.map(([id, p]) => `<path class="c" data-id="${id}" d="${p}"/>`).join('');
    const paths = this.g.querySelectorAll('path.c'), NS = 'http://www.w3.org/2000/svg';
    const dots = document.createDocumentFragment();
    d.items.forEach(([id, , x, y, w, h], i) => {
      const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('cx', x); dot.setAttribute('cy', y);
      const label = document.createElementNS(NS, 'text'); label.setAttribute('x', x); label.setAttribute('y', y); label.style.display = 'none';
      this.items.set(id, { id, x, y, w, h, path: paths[i], dot, label, cls: '' });
      dots.append(dot);
    });
    this.g.append(dots); for (const o of this.items.values()) this.g.append(o.label);
    this.w = 0; this.resize();
  }
  resize() {
    const W = this.host.clientWidth, H = this.host.clientHeight, first = !this.w, old = [this.w, this.h, this.min];
    if (!W || !H) return;
    this.w = W; this.h = H;
    this.min = Math.min(W / this.data.w, H / this.data.h) * 0.98;
    this.max = this.min * 30;
    if (first || Math.abs(this.k - old[2]) < 1e-6) return this.fit();
    this.x += (W - old[0]) / 2; this.y += (H - old[1]) / 2; this.k = Math.max(this.min, this.k); this.draw();
  }
  fit() { this.k = this.min; this.x = (this.w - this.data.w * this.k) / 2; this.y = (this.h - this.data.h * this.k) / 2; this.draw(); }
  zoom(f, cx = this.w / 2, cy = this.h / 2) {
    const k = Math.min(this.max, Math.max(this.min, this.k * f)), r = k / this.k;
    this.x = cx - (cx - this.x) * r; this.y = cy - (cy - this.y) * r; this.k = k; this.draw();
  }
  clamp() {
    const c = (v, size, view) => size <= view ? (view - size) / 2 : Math.min(view * 0.35, Math.max(view * 0.65 - size, v));
    this.x = c(this.x, this.data.w * this.k, this.w); this.y = c(this.y, this.data.h * this.k, this.h);
  }
  draw() {
    this.clamp();
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.g.setAttribute('transform', `translate(${this.x} ${this.y}) scale(${this.k})`);
      if (this.drawn !== this.k) { this.drawn = this.k; this.scaleMarks(); }
    });
  }
  scaleMarks() {
    const k = this.k, z = k / this.min;
    this.r = this.still ? 0 : Math.min(7, 2.4 + z * 0.8);
    const lim = this.still ? 0 : Math.min(9, 4 + z);
    for (const o of this.items.values()) {
      o.small = Math.max(o.w, o.h) * k < lim;
      o.dot.style.display = o.small ? '' : 'none';
      if (o.small) o.dot.setAttribute('r', this.r / k);
      this.fitLabel(o);
    }
  }
  fitLabel(o) {
    if (!o.text) { o.label.style.display = 'none'; return; }
    const px = Math.min(15, Math.max(10.5, o.w * this.k / o.text.length * 1.5));
    const show = o.w * this.k * 1.05 > o.text.length * px * 0.5 && o.h * this.k > px * 1.1;
    o.label.style.display = show ? '' : 'none';
    if (show) o.label.setAttribute('font-size', px / this.k);
  }
  set(id, cls, text) {
    const o = this.items.get(id); if (!o) return;
    o.path.setAttribute('class', 'c ' + cls); o.dot.setAttribute('class', cls);
    o.cls = cls; o.label.setAttribute('class', cls);
    if (text !== undefined) { o.text = text; o.label.textContent = text; this.fitLabel(o); }
  }
  flash(id, cls, ms) {
    const o = this.items.get(id); if (!o) return;
    for (const el of [o.path, o.dot]) { el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); }
  }
  // Bring a country into the part of the map that is actually visible (a phone keyboard may cover the rest).
  show(id, close) {
    const o = this.items.get(id), top = this.host.getBoundingClientRect().top;
    const H = Math.max(90, Math.min(this.h, (window.visualViewport ? visualViewport.height : innerHeight) - top));
    if (close) { const want = 60 / Math.max(o.w, o.h, 1); if (this.k < want) this.k = Math.min(this.max, want, this.min * 12); }
    const sx = o.x * this.k + this.x, sy = o.y * this.k + this.y;
    if (close || sx < 30 || sx > this.w - 30 || sy < 30 || sy > H - 30) { this.x = this.w / 2 - o.x * this.k; this.y = H / 2 - o.y * this.k; }
    this.draw();
  }
  at(px, py) {
    const b = this.host.getBoundingClientRect();
    const under = (x, y) => document.elementFromPoint(x + b.left, y + b.top)?.closest?.('.map path.c')?.dataset.id;
    let near = null, best = 1e9;
    for (const o of this.items.values()) if (o.small) { const d = Math.hypot(o.x * this.k + this.x - px, o.y * this.k + this.y - py); if (d < best) { best = d; near = o.id; } }
    const hit = under(px, py);
    if (best <= this.r + (hit ? 1 : 6)) return near;
    if (hit) return hit;
    if (best < 22) return near;
    for (const r of [7, 13]) for (let a = 0; a < 8; a++) { const id = under(px + r * Math.cos(a * Math.PI / 4), py + r * Math.sin(a * Math.PI / 4)); if (id) return id; }
    return null;
  }
  bind() {
    const s = this.svg, pts = new Map(); let moved = 0, multi = false;
    const pos = e => { const b = this.host.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    s.addEventListener('pointerdown', e => { if (!pts.size) { moved = 0; multi = false; } else multi = true; pts.set(e.pointerId, pos(e)); s.setPointerCapture(e.pointerId); });
    s.addEventListener('pointermove', e => {
      const a = pts.get(e.pointerId); if (!a) return;
      const b = pos(e), other = [...pts].find(([id]) => id !== e.pointerId)?.[1];
      moved += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (other) {
        const d0 = Math.hypot(a[0] - other[0], a[1] - other[1]), d1 = Math.hypot(b[0] - other[0], b[1] - other[1]);
        this.x += (b[0] - a[0]) / 2; this.y += (b[1] - a[1]) / 2;
        if (d0 > 5) this.zoom(d1 / d0, (b[0] + other[0]) / 2, (b[1] + other[1]) / 2);
      } else if (moved > 7) { this.x += b[0] - a[0]; this.y += b[1] - a[1]; this.draw(); }
      pts.set(e.pointerId, b);
    });
    const up = e => { if (!pts.delete(e.pointerId)) return; if (e.type === 'pointerup' && !pts.size && !multi && moved <= 7) this.onTap?.(this.at(...pos(e))); };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
    s.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), ...pos(e)); }, { passive: false });
  }
}
window.MapView = MapView;
