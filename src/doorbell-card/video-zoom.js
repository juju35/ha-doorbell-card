// ── Zoom in on the picture (juju35/ha-camera#145) ───────────────────────────
// Digital zoom of the video, in the card as in fullscreen, as on ha-camera: two fingers (or a trackpad pinch), a
// double tap (2.5× on the point tapped, and back), the mouse wheel in fullscreen; one finger or the mouse then moves
// the picture. Only a transform changes: the stream goes on. The zoom keeps the point of the picture at the centre, as
// a fraction of it, so that it holds when the video changes size (a phone turned).
export const DB_ZOOM_TAP = 2.5;
export const DB_ZOOM_MAX = 5;
export const DB_DOUBLE_TAP_MS = 280;
export const DB_ZOOM_SLOP = 8;

// The page closes up under an element in fullscreen: near its end, it scrolls up. Where everything around `el` is
// scrolled to, now; the function returned goes back there, once out of fullscreen.
export function dbKeepScroll(el) {
  const kept = [];
  for (let n = el; n; n = n.assignedSlot || n.parentNode || n.host) if (n.scrollTop > 0) kept.push([n, n.scrollTop]);
  return () => {
    const put = () => {
      for (const [n, top] of kept) if (n.scrollTop !== top) n.scrollTo({ top, behavior: "instant" });
    };
    put();
    // The browser puts the element back in the page before this frame is painted, and gives the window its size back a
    // little later: until then, the page may be too short
    requestAnimationFrame(put);
    window.addEventListener("resize", put);
    setTimeout(() => window.removeEventListener("resize", put), 500);
  };
}

// The browser's own fullscreen, the page back in its place on the way out
export function dbGoFull(el) {
  const back = dbKeepScroll(el);
  const left = () => {
    if (el.matches(":fullscreen")) return;
    el.removeEventListener("fullscreenchange", left);
    back();
  };
  el.addEventListener("fullscreenchange", left);
  return el.requestFullscreen().catch(() => el.removeEventListener("fullscreenchange", left));
}

// What scrolls the page around an element: the first ancestor that scrolls (shadow roots crossed), else the page
export function dbScroller(el) {
  for (let n = el.parentNode; n; n = n.assignedSlot || n.parentNode || n.host) {
    if (n.nodeType !== 1 || n === document.body || n === document.documentElement) continue;
    if (n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
  }
  return document.scrollingElement;
}

export class DbVideoZoom {
  // `shows()`: there is a picture to zoom in on; `full()`: fullscreen (the wheel zooms there); `changed(k)`: the zoom
  // changed; `gesture()`: a drag or a pinch starts
  constructor(tile, stream, { full, shows, changed, gesture }) {
    this._tile = tile;
    this._stream = stream;
    this._full = full;
    this._shows = shows;
    this._changed = changed;
    this._gesture = gesture;
    this._pts = new Map();
    this.k = 1;
    this._cx = 0.5;
    this._cy = 0.5;
    // The last press moved the image or pinched it: its click is not a tap
    this.moved = false;
    const active = { passive: false };
    tile.addEventListener("pointerdown", (ev) => this._down(ev));
    tile.addEventListener("pointermove", (ev) => this._move(ev));
    for (const type of ["pointerup", "pointercancel"]) tile.addEventListener(type, (ev) => this._up(ev));
    // Two fingers, or one on a zoomed image: ours, not the page's scroll nor its own zoom
    const hold = (ev) => {
      if ((ev.touches.length > 1 || (this.k > 1 && ev.type === "touchmove")) && ev.cancelable && this._pts.size) ev.preventDefault();
    };
    tile.addEventListener("touchstart", hold, active);
    tile.addEventListener("touchmove", hold, active);
    tile.addEventListener("wheel", (ev) => this._wheel(ev), active);
    if (typeof ResizeObserver === "function") this._resize = new ResizeObserver(() => this._apply());
  }

  // Double tap: in on that point of the screen, or back to the whole image
  toggle(x, y) {
    this._ease();
    if (this.k > 1) this.reset();
    else this._zoomAt(DB_ZOOM_TAP, x, y);
  }

  reset() {
    this.k = 1;
    this._apply();
  }

  // The press is on the picture, not on a control over it, and there is a picture
  _on(ev) {
    return this._shows() && !ev.composedPath().some((n) => n.localName === "button");
  }

  _down(ev) {
    if (ev.isPrimary) {
      this._pts.clear();
      this.moved = false;
    }
    if (ev.button > 0 || this._pts.size > 1 || !this._on(ev)) return;
    this._pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this._pts.size === 2) this._start();
  }

  _move(ev) {
    const p = this._pts.get(ev.pointerId);
    if (!p) return;
    // Let go outside, its release never came here: back over the image with no button held, it is not dragged
    if (ev.pointerType === "mouse" && !ev.buttons) {
      this._up(ev);
      return;
    }
    const dx = ev.clientX - p.x;
    const dy = ev.clientY - p.y;
    if (this._pts.size === 1) {
      if (this.k === 1 || (!this.moved && Math.hypot(dx, dy) < DB_ZOOM_SLOP)) return;
      if (!this.moved) {
        this._start();
        // The mouse may leave the tile while it drags
        try {
          this._tile.setPointerCapture(ev.pointerId);
        } catch (_e) {}
      }
      Object.assign(p, { x: ev.clientX, y: ev.clientY });
      const left = this._pan(dx, dy);
      // In the grid, a finger past the top or the bottom of the image scrolls the page: a zoomed tile does not trap it
      if (left && ev.pointerType === "touch" && !this._full()) dbScroller(this._tile)?.scrollBy({ top: -left, behavior: "instant" });
      return;
    }
    const [other] = [...this._pts].filter(([id]) => id !== ev.pointerId).map(([, o]) => o);
    const before = Math.hypot(p.x - other.x, p.y - other.y);
    Object.assign(p, { x: ev.clientX, y: ev.clientY });
    const after = Math.hypot(p.x - other.x, p.y - other.y);
    if (before > 0) this._zoomAt((this.k * after) / before, (p.x + other.x) / 2, (p.y + other.y) / 2);
    // The point between the fingers moved by half of what this one did
    if (this.k > 1) this._pan(dx / 2, dy / 2);
  }

  _up(ev) {
    // Left all but at its size: the whole image
    if (this._pts.delete(ev.pointerId) && !this._pts.size && this.k > 1 && this.k < 1.05) this.reset();
  }

  _start() {
    this.moved = true;
    this._gesture();
  }

  // A trackpad pinch comes as a wheel with Ctrl; the plain wheel scrolls the page, except in fullscreen
  _wheel(ev) {
    if ((!ev.ctrlKey && !this._full()) || !this._on(ev) || (this.k === 1 && ev.deltaY >= 0)) return;
    ev.preventDefault();
    const delta = ev.deltaMode ? ev.deltaY * 16 : ev.deltaY;
    this._zoomAt(this.k * Math.exp(Math.max(-60, Math.min(60, delta)) * -(ev.ctrlKey ? 0.01 : 0.004)), ev.clientX, ev.clientY);
  }

  // The picture's own box in the tile (offset*: not moved by the transform), and the video's
  _box() {
    const { offsetLeft: l, offsetTop: t, offsetWidth: w, offsetHeight: h } = this._stream;
    return { l, t, w, h, W: this._tile.clientWidth, H: this._tile.clientHeight };
  }

  _zoomAt(k, x, y) {
    const { w, h, W, H } = this._box();
    if (!w || !h) return;
    const r = this._tile.getBoundingClientRect();
    const next = Math.max(1, Math.min(DB_ZOOM_MAX, k));
    // From the centre of the tile to the point: it stays under the finger
    const px = x - r.left - W / 2;
    const py = y - r.top - H / 2;
    this._cx += px / (w * this.k) - px / (w * next);
    this._cy += py / (h * this.k) - py / (h * next);
    this.k = next;
    this._apply();
  }

  // Returns the part of dy the image could not follow, at its top or bottom edge
  _pan(dx, dy) {
    const { w, h } = this._box();
    if (!w || !h) return 0;
    this._cx -= dx / (w * this.k);
    this._cy -= dy / (h * this.k);
    const wanted = this._cy;
    this._apply();
    return (this._cy - wanted) * h * this.k;
  }

  _apply() {
    const { style } = this._stream;
    // From the first move on: a slow pinch goes by less than 1 % at a time
    const on = this.k > 1;
    if (on !== !!this._shown) {
      this._shown = on;
      this._tile.toggleAttribute("zoomed", on);
      if (on) for (const el of [this._tile, this._stream]) this._resize?.observe(el);
      else this._resize?.disconnect();
    }
    if (!on) {
      this.k = 1;
      this._cx = 0.5;
      this._cy = 0.5;
      style.transform = "";
      this._changed(1);
      return;
    }
    const b = this._box();
    if (!b.w || !b.h) return;
    // No gap at the edges of the tile; an image smaller than it (fullscreen bars) stays centred
    const place = (c, size, view) => {
      if (size <= view) return 0.5;
      const half = view / 2 / size;
      return Math.max(half, Math.min(1 - half, c));
    };
    this._cx = place(this._cx, b.w * this.k, b.W);
    this._cy = place(this._cy, b.h * this.k, b.H);
    const x = b.W / 2 - this._cx * b.w * this.k - b.l;
    const y = b.H / 2 - this._cy * b.h * this.k - b.t;
    style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${this.k.toFixed(4)})`;
    this._changed(this.k);
  }

  // A double tap glides (not with reduced motion: see the stylesheet); fingers are followed at once
  _ease() {
    this._tile.setAttribute("zoom-ease", "");
    clearTimeout(this._easing);
    this._easing = setTimeout(() => this._tile.removeAttribute("zoom-ease"), 220);
  }
}
