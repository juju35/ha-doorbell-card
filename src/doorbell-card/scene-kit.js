// ---------------------------------------------------------------------------
// What the header is drawn with: shapes, lights, the wall and the floor.
// A scene is 256 × 90 (x 200 to 456), standing on the floor at y 80.
// ---------------------------------------------------------------------------
// Ids of the gradients and masks: counted again for each scene, so that the same scene always gives the same markup
// (a card lives in its own shadow root, where its ids cannot clash with another's). `prefix` tells its drawings apart.
let idPrefix = "";
let idCount = 0;
export const countIds = (prefix) => {
  idPrefix = prefix;
  idCount = 0;
};
export const nextId = () => `sc-${idPrefix}${++idCount}`;
export const seq = (a, b, step = 1) => {
  const [from, to] = b === undefined ? [0, a] : [a, b];
  return Array.from({ length: Math.max(0, Math.ceil((to - from) / step)) }, (_, i) => from + i * step);
};

// The day or night colours of a scene: called with the two values, it gives the one to use. `t`, `t2` and `hi` are quiet
// tones of the wall, for what must stay behind the subject.
export const scenePalette = ([day, dark, ground, darkGround], night) => {
  const k = (d, n) => (night ? n : d);
  k.n = night;
  k.wall = night ? dark : day;
  k.floor = night ? darkGround : ground;
  k.t = night ? mixHex(k.wall, "#ffffff", 0.075) : mixHex(k.wall, "#40526a", 0.115);
  k.t2 = night ? mixHex(k.wall, "#ffffff", 0.13) : mixHex(k.wall, "#40526a", 0.2);
  k.hi = night ? mixHex(k.wall, "#ffffff", 0.04) : mixHex(k.wall, "#ffffff", 0.55);
  return k;
};
export const mixHex = (a, b, t) => {
  const at = (c, i) => Number.parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
};
const greyed = (c, t) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  const y = Math.round(0.3 * r + 0.59 * g + 0.11 * b).toString(16).padStart(2, "0");
  return mixHex(c, `#${y}${y}${y}`, t);
};

// Pulls every colour of a drawing towards the wall, `m` from 0 (as it is) to 1 (the wall).
export const muted = (k, svg, m = k(0.56, 0.6)) =>
  svg.replace(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi, (c) => {
    const full = c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join("")}` : c;
    return full === "#000000" ? full : mixHex(greyed(full, 0.42), k.wall, m);
  });

// Shapes, as markup.
export const rectSvg = (x, y, w, h, f, rx = 0, e = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"${rx ? ` rx="${rx}"` : ""} ${e}/>`;

// A shape filled with one colour fading from `o1` to `o2`: light spilling on the floor, a beam.
export const fadeSvg = (d, c, o1, o2, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => {
  const i = nextId();
  return `<linearGradient id="${i}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${c}" stop-opacity="${o1}"/><stop offset="1" stop-color="${c}" stop-opacity="${o2}"/></linearGradient><path d="${d}" fill="url(#${i})"/>`;
};
export const dotSvg = (x, y, r, f, e = "") =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}/>`;
export const pathSvg = (d, f = "none", s = null, w = 2, e = "") =>
  `<path d="${d}" fill="${f}"${s ? ` stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : ""} ${e}/>`;

// Fades a drawing in from x `a` to x `b_`.
export const fadedIn = (g, a = 202, b_ = 262) => {
  const i = nextId();
  return `<linearGradient id="${i}l" gradientUnits="userSpaceOnUse" x1="${a}" y1="0" x2="${b_}" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="${i}" maskUnits="userSpaceOnUse" x="150" y="-20" width="320" height="120"><rect x="150" y="-20" width="320" height="120" fill="url(#${i}l)"/></mask><g mask="url(#${i})">${g}</g>`;
};

// The contact shadow of something standing on the floor.
export const shadowSvg = (x, w, k) =>
  `<ellipse cx="${x}" cy="81.5" rx="${w}" ry="2.6" fill="#000" opacity="${k(0.16, 0.4)}"/>`;
export const labelSvg = (x, y, t, sz, f, a = "middle", w = 700) =>
  `<text x="${x}" y="${y}" font-family="Roboto, sans-serif" font-size="${sz}" font-weight="${w}" fill="${f}" text-anchor="${a}">${t}</text>`;

// A halo around (x, y), in the colour of a light.
export const glowSvg = (x, y, r, c, o = 0.6, ry = null) => {
  const i = nextId();
  return `<radialGradient id="${i}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset=".45" stop-color="${c}" stop-opacity="${o * 0.45}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry || r}" fill="url(#${i})"/>`;
};
export const band = (y, h, c) =>
  rectSvg(-1200, y, 1656, h, c);
export const tiled = (w, h, inner, x, y, ww, hh, e = "") => {
  const i = nextId();
  return `<pattern id="${i}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${inner}</pattern><rect x="${x}" y="${y}" width="${ww}" height="${hh}" fill="url(#${i})" ${e}/>`;
};
export const sheenSvg = (x, y, w, h, rx = 0, a = 0.3, b = 0.16) => {
  const i = nextId();
  return `<linearGradient id="${i}"><stop offset="0" stop-color="#fff" stop-opacity="${a}"/><stop offset=".22" stop-color="#fff" stop-opacity="${a * 0.35}"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${b}"/></linearGradient><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#${i})"/>`;
};
export const lanternSvg = (x, y, k, on = true) => {
  const m = k("#2f3a47", "#aab4c4");
  return (on ? glowSvg(x, y + 7, 20, "#ffd766", k(0.55, 0.8)) : "") + pathSvg(`M${x - 6} ${y - 4}h6v3`, "none", m, 1.6) +
    pathSvg(`M${x - 5} ${y + 1}l5 -4l5 4Z`, m) + pathSvg(`M${x - 4} ${y + 1}h8l-1.4 11h-5.2Z`, on ? "#ffe08a" : k("#e6eaef", "#5b6170"), m, 1.2) +
    rectSvg(x - 1.4, y + 4, 2.8, 5, on ? "#fff6d0" : "#b9b4aa", 1);
};
export const personSvg = (x, k, c = "#1e88e5", h = 52, skin = "#f0b994", hair = "#5a3a28") => {
  hair = k(hair, mixHex(hair, "#d9a066", 0.35));
  const z = h / 64;
  const d = mixHex(c, "#000000", 0.2);
  const l = mixHex(c, "#ffffff", 0.22);
  const tr = k("#33475f", "#2a3b55");
  return shadowSvg(x, 12 * z, k) + `<g transform="translate(${x} 80) scale(${z})">` + pathSvg("M-6.4 -28h12.8l-.4 24h-5l-.7 -17h-.6l-.7 17h-5Z", tr) +
    pathSvg("M-6.2 -24.6h12.4", "none", mixHex(tr, "#000000", 0.25), 1) + rectSvg(-7.4, -4.6, 7, 4.6, "#6b4630", 1.8) +
    rectSvg(0.4, -4.6, 7, 4.6, "#6b4630", 1.8) + pathSvg("M-7.4 -.8h7M.4 -.8h7", "none", "#f3ede2", 1.1) + pathSvg("M-7 -47q-4.6 .4 -5.2 5.6l-1 12.6q0 2 1.7 2t1.9 -1.9l1.3 -9.6v11.6q0 1.4 1.4 1.4h12.6q1.4 0 1.4 -1.4v-11.6l1.3 9.6q.2 1.9 1.9 1.9t1.7 -2l-1 -12.6q-.6 -5.2 -5.2 -5.6Z", c) +
    pathSvg("M-6.4 -40v13M6.4 -40v13", "none", d, 1) + pathSvg("M-3.4 -47.4q3.4 4.4 6.8 0", "none", l, 1.6) + pathSvg("M0 -43v16", "none", d, 0.8) +
    rectSvg(2.4, -39, 3.6, 3.6, l, 0.6) + dotSvg(-11.6, -26.4, 2, skin) + dotSvg(11.6, -26.4, 2, skin) + rectSvg(-2.4, -51, 4.8, 5, mixHex(skin, "#7a4a28", 0.15)) +
    dotSvg(0, -57, 7.2, skin) + dotSvg(-7, -56.6, 1.5, skin) + dotSvg(7, -56.6, 1.5, skin) + pathSvg("M-7.7 -57q-1 -9.4 7.7 -9.4t7.7 9.4q-1.4 -4.8 -5 -5.2q-5.4 1.6 -10.4 5.2Z", hair) +
    dotSvg(-2.7, -56.4, 1, "#2b2118") + dotSvg(2.7, -56.4, 1, "#2b2118") + pathSvg("M-2.4 -53.4q2.4 2 4.8 0", "none", "#8a3d32", 1) +
    pathSvg("M-4.4 -59.2h2.8M1.6 -59.2h2.8", "none", hair, 0.8) + "</g>";
};
export const facadeSvg = (k, win = true, x = 218) => {
  let g = "";
  if (win) {
    g += rectSvg(x + 10, 14, 30, 34, "#ffffff", 1, 'stroke="#b9a583" stroke-width="1"') + rectSvg(x + 13, 17, 11, 13, "#9fcdec") +
      rectSvg(x + 26, 17, 11, 13, "#9fcdec") + rectSvg(x + 13, 32, 11, 13, "#9fcdec") + rectSvg(x + 26, 32, 11, 13, "#9fcdec") +
      pathSvg(`M${x + 14} 28l7 -9M${x + 27} 28l7 -9`, "none", "#ffffff", 1.2);
    for (const q of [x - 2, x + 41]) {
      g += rectSvg(q, 13, 11, 36, "#3f8a6c", 0.8) + pathSvg(seq(8).map((i) => `M${q + 2} ${17 + i * 4}h7`).join(""), "none", "#2c6a51", 1);
    }
    g += rectSvg(x + 7, 49, 36, 3, "#c9b18c", 0.8) + rectSvg(x + 9, 52, 32, 6, "#b5663f", 1) + seq(6).map((i) => dotSvg(x + 12 + i * 5.2, 50.5 - i % 2 * 2, 2.5, ["#ff6f91", "#ffd166", "#ff8a5c"][i % 3])).join("") +
      pathSvg(seq(6).map((i) => `M${x + 11 + i * 5} 53q-1 -4 1 -6`).join(""), "none", "#4d9438", 1);
  }
  g += rectSvg(424, 0, 5, 80, "#d9c7a6") + pathSvg("M424 20h5M424 52h5", "none", "#a99470", 1) + pathSvg("M446 80q-5 -20 1 -34t-3 -30", "none", "#5d9a4c", 1.6) +
    [[-4, 70], [3, 62], [-5, 52], [4, 46], [-1, 36], [-6, 26], [2, 20]].map(([dx, y]) => pathSvg(`M${446 + dx} ${y}q-5 -4 0 -7q5 3 0 7Z`, "#6fae5d")).join("");
  return fadedIn(muted(k, g, k(0.48, 0.55)), 196, 240);
};
export const leafSvg = (x, y, w, h, k, c = "#8f5d33", lock = null) => {
  let ww;
  c = k(c, mixHex(c, "#000000", 0.2));
  const d = mixHex(c, "#000000", 0.32);
  const l = mixHex(c, "#ffffff", 0.24);
  const p = mixHex(c, "#000000", 0.1);
  let o = rectSvg(x, y, w, h, c) + pathSvg([[0.07, 0.8], [0.5, -1], [0.93, 0.8]].map(([a, b_]) => `M${x + w * a} ${y}q${b_} ${h * 0.3} 0 ${h * 0.5}t0 ${h * 0.5}`).join(""), "none", mixHex(c, "#000000", 0.13), 0.7);
  const [gx, gw] = [x + w * 0.18, w * 0.64];
  o += rectSvg(gx - 1.4, y + 4.6, gw + 2.8, 14.8, d, 1) + rectSvg(gx, y + 6, gw, 12, k("#bfe2f7", "#ffd86b"), 0.6) +
    pathSvg(`M${gx + gw / 3} ${y + 6}v12M${gx + gw * 2 / 3} ${y + 6}v12`, "none", c, 1.6) + pathSvg(`M${gx + 2} ${y + 15}l5 -7`, "none", "#ffffff", 1.1, 'opacity=".7"');
  for (const [yy, hh] of [[y + 23, 17], [y + 45, 17]]) {
    for (const xx of [x + w * 0.13, x + w * 0.54]) {
      ww = w * 0.33;
      o += rectSvg(xx, yy, ww, hh, p, 0.8) + pathSvg(`M${xx} ${yy + hh}V${yy}h${ww}`, "none", d, 1) + pathSvg(`M${xx + ww} ${yy}v${hh}h${-ww}`, "none", l, 0.9) +
        rectSvg((xx + 2.6), yy + 2.6, (ww - 5.2), hh - 5.2, mixHex(c, "#ffffff", 0.07), 0.6);
    }
  }
  o += rectSvg(x + w * 0.36, y + 41.2, w * 0.28, 2.6, "#d9b45c", 0.6) + rectSvg(x + 1.5, y + h - 5, w - 3, 4, "#d9b45c", 0.6, 'opacity=".85"') +
    [8, h / 2 - 3, h - 15].map((q) => rectSvg(x - 1.4, y + q, 2.8, 6, "#aab4c1", 0.6)).join("");
  return o + sheenSvg(x, y, w, h, 0, 0.14, 0.12);
};
export const frameSvg = (x, w, k, top = 5) => {
  const f = k("#ffffff", "#8d99ad");
  const g = mixHex(f, "#5b6778", 0.3);
  const l = mixHex(f, "#5b6778", 0.14);
  return rectSvg(x - 9, top - 3, w + 18, 5, f, 1) + rectSvg(x - 9, top + 1.2, w + 18, 1.2, g) + rectSvg(x - 7, top + 2, w + 14, 78 - top, g) +
    rectSvg(x - 6.2, top + 2, w + 12.4, 78 - top, f) + rectSvg(x - 3.6, top + 2, 1, 78 - top, l) + rectSvg(x + w + 2.6, top + 2, 1, 78 - top, l) +
    rectSvg(x - 1, top + 3, w + 2, 77 - top, mixHex(f, "#39424e", 0.45)) + rectSvg(x - 8, 78.6, w + 16, 2.4, mixHex(f, "#5b6778", 0.42), 0.6);
};
export const cornersSvg = (x1, y1, x2, y2) => {
  const l = 9;
  return pathSvg(`M${x1} ${y1 + l}V${y1}H${x1 + l}M${x2 - l} ${y1}H${x2}V${y1 + l}M${x2} ${y2 - l}V${y2}H${x2 - l}M${x1 + l} ${y2}H${x1}V${y2 - l}`, "none", "#ff8a00", 3);
};

// Wall and floor, by day and by night.
export const WALLS = {
  main: ["#fbdcae", "#3a3027", "#98a1ab", "#4b535e"],
};

// The front of a house, in boards, of any width: the scene stands on its right edge (x 456), they repeat to the left.
export const wallSvg = (k) => {
  const w = k.wall;
  const joint = mixHex(w, k("#a9773a", "#000000"), k(0.26, 0.3));
  const rows = seq(1, 10).map((i) => i * 8);
  const boards = pathSvg(rows.map((y) => `M0 ${y}H240`).join(""), "none", joint, 1) + pathSvg(rows.map((y) => `M0 ${y + 1}H240`).join(""), "none", "#ffffff", 0.7, `opacity="${k(0.4, 0.05)}"`) +
    pathSvg("M6 8v8M62 32v8M214 16v8M38 56v8M200 48v8M120 64v8M150 16v8", "none", joint, 1);
  return band(0, 80.5, w) + fadeSvg("M-1200 0H456V80H-1200Z", k("#6b5a48", "#000000"), 0, k(0.1, 0.22)) + tiled(240, 80, boards, -1200, 0, 1656, 80);
};

// The 10 px of pavement under it.
export const floorSvg = (k) => {
  const c = k.floor;
  const joint = mixHex(c, "#000000", 0.2);
  return band(80, 10, c) + band(80, 3, mixHex(c, "#ffffff", k(0.25, 0.12))) + band(83, 0.9, joint) + tiled(34, 90, pathSvg("M20 80v3", "none", joint, 0.8), -1200, 80, 1656, 3);
};
