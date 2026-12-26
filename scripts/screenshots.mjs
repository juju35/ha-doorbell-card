// Renders the cards with mock doorbell data and saves the README screenshots.
// Usage: npm run build && npm run screenshots
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as icons from "@mdi/js";
import { chromium } from "playwright";
import { callWS, devices, entities, NOW, states } from "./mock-states.mjs";
import { unchanged } from "./pixels.mjs";
import { shots, gifs } from "./screenshot-list.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

// Every capture is rendered to a temporary file and copied over screenshots/<file> only when its decoded pixels
// differ (scripts/pixels.mjs): a run that draws the same pictures changes no file, so the workflow commits nothing.
const work = mkdtempSync(join(tmpdir(), "db-shots-"));
const keep = (fresh, name) => {
  const target = `${root}screenshots/${name}`;
  if (unchanged(fresh, target)) return console.log(`screenshots/${name} (unchanged)`);
  copyFileSync(fresh, target);
  console.log(`screenshots/${name}`);
};
const cardJs = readFileSync(`${root}dist/doorbell-card.js`, "utf8");

// Every uncaught page error is collected here; the script exits non-zero when any occurred,
// so a card that throws on load cannot silently produce blank screenshots.
const pageErrors = [];

const THEMES = {
  light: {
    "--primary-background-color": "#e8eaed",
    "--secondary-background-color": "#ececec",
    "--card-background-color": "#ffffff",
    "--primary-text-color": "#212121",
    "--secondary-text-color": "#727272",
    "--divider-color": "rgba(0,0,0,.12)",
  },
  dark: {
    "--primary-background-color": "#111111",
    "--secondary-background-color": "#282828",
    "--card-background-color": "#1c1c1c",
    "--primary-text-color": "#e1e1e1",
    "--secondary-text-color": "#9b9b9b",
    "--divider-color": "rgba(225,225,225,.12)",
  },
};

// Minimal stand-in for Home Assistant's <ha-card>.
const HA_CARD = `customElements.define("ha-card", class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      "<style>:host{display:block;background:var(--card-background-color);border-radius:12px;" +
      "border:1px solid var(--divider-color);color:var(--primary-text-color);overflow:hidden}</style><slot></slot>";
  }
});`;

// Stand-ins for Home Assistant's players (the camera's picture, as if it played) and icons, on a page seen over HTTPS
// for the microphone; no fullscreen of the browser's own, as on an iPhone: the capture is the page.
const PLAYERS = `customElements.define("ha-camera-stream", class extends HTMLElement {});
customElements.define("ha-web-rtc-player", class extends HTMLElement {
  connectedCallback() {
    // Centred by the player: inlinePictures() puts another element in the picture's place
    this.style.cssText = "display:flex;align-items:center";
    this.innerHTML = "<img alt=''>";
    this.firstChild.src = this.posterUrl;
    this.fitMode = this._fit;
    // Its first frame is in
    setTimeout(() => this.dispatchEvent(new Event("load", { bubbles: true, composed: true })));
  }
  set fitMode(v) {
    this._fit = v;
    if (this.firstChild) this.firstChild.style.cssText = "position:static;width:100%;" + (v === "contain" ? "height:auto;aspect-ratio:16/9" : "height:100%");
  }
  get fitMode() { return this._fit; }
  async toggleMicrophone() {}
});
Element.prototype.requestFullscreen = undefined;
Object.defineProperty(window, "isSecureContext", { value: true });
Object.defineProperty(document, "pictureInPictureEnabled", { value: true });`;
const HA_ICON = `customElements.define("ha-icon", class extends HTMLElement {
  static observedAttributes = ["icon"];
  attributeChangedCallback() { this.draw(); }
  connectedCallback() { this.draw(); }
  draw() {
    this.style.cssText = "display:inline-flex;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)";
    this.innerHTML = '<svg viewBox="0 0 24 24" style="width:100%;height:100%;fill:currentColor"><path d="' + (window.mdi[this.getAttribute("icon")] || "") + '"/></svg>';
  }
});`;
// The icons the recordings use, by their Home Assistant name.
const recordings = readFileSync(`${root}src/doorbell-card/recordings.js`, "utf8");
const MDI = Object.fromEntries([...new Set(recordings.match(/mdi:[a-z-]+/g))].map((n) => [n, icons[n.replace(/[:-](.)/g, (_, c) => c.toUpperCase())]]));

const page_html = (theme, width) => `<!doctype html><html><head><meta charset="utf-8">
<style>
  :root { ${Object.entries(THEMES[theme]).map(([k, v]) => `${k}:${v};`).join("")} }
  body { margin: 0; padding: 16px; background: var(--primary-background-color); color: var(--primary-text-color);
         font-family: Roboto, "Segoe UI", Helvetica, Arial, sans-serif; width: ${width}px; }
</style></head><body><div id="root"></div></body></html>`;

// Opens a card on a fresh page (its script declares top-level names, which cannot be evaluated twice in one page)
// and mounts it with the mock hass; `overrides` patch the mock states for this shot only. The page clock is frozen
// at the mock data's NOW, in UTC, so that "5 minutes ago" and the ringing time read the same on every run.
async function openCard(browser, { file, type, config, theme, width, overrides, viewport }) {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: viewport ? { width: viewport[0], height: viewport[1] } : { width: 1000, height: 2000 }, timezoneId: "UTC", locale: "en-US" });
  await page.clock.setFixedTime(new Date(NOW));
  page.on("pageerror", (err) => {
    console.error(`pageerror (${file}): ${err.message}`);
    pageErrors.push(`${file}: ${err.message}`);
  });
  await page.setContent(page_html(theme, width));
  await page.addScriptTag({ content: HA_CARD });
  await page.addScriptTag({ content: `window.mdi = ${JSON.stringify(MDI)};${HA_ICON}${PLAYERS}` });
  await page.addScriptTag({ content: cardJs });
  await page.addScriptTag({ content: `window.inlinePictures = ${inlinePictures};` });
  await page.exposeFunction("mockCallWS", (msg) => callWS(msg));
  await page.evaluate(
    ({ type, config, states, entities, devices, overrides, theme }) => {
      for (const [id, o] of Object.entries(overrides || {})) states[id] = { ...states[id], ...o, attributes: { ...states[id]?.attributes, ...o.attributes } };
      const el = document.createElement(type);
      el.setConfig({ type: `custom:${type}`, ...config });
      el.hass = {
        states, entities, devices, language: "en", locale: { language: "en" }, themes: { darkMode: theme === "dark" }, callService: () => {},
        callWS: (msg) => window.mockCallWS(msg), config: { time_zone: "UTC" }, user: { is_admin: true },
      };
      document.getElementById("root").appendChild(el);
    },
    { type, config, states, entities, devices, overrides, theme }
  );
  return page;
}


// The doorbell pictures are SVG <img>: their CSS animations run in a document of their own, out of reach of
// document.getAnimations() and of Playwright's `animations: "disabled"`. For the capture each one is redrawn inline,
// in a shadow root of its own (its styles and ids stay apart), at the same size and with the same filter, so that
// its animations can be reset (screenshots) or paused and stepped (GIFs). Returns every animation of the page: those
// of the document and of every shadow root, the card's and the pictures' included (document.getAnimations() leaves
// out the shadow trees; a root's getAnimations() includes those of ::before / ::after, which Element.getAnimations()
// leaves out). Run before every frame: a card re-render puts the <img> back, and stepping restarts from the same
// times anyway.
function inlinePictures() {
  const card = document.querySelector("#root").firstElementChild.shadowRoot;
  window.pictureRoots ||= [];
  for (const img of card.querySelectorAll("img")) {
    const src = img.getAttribute("src") || "";
    if (!src.startsWith("data:image/svg+xml,")) continue;
    const svg = new DOMParser().parseFromString(decodeURIComponent(src.slice(src.indexOf(",") + 1)), "image/svg+xml").documentElement;
    const box = img.getBoundingClientRect();
    const host = document.createElement("div");
    host.style.cssText = `width:${box.width}px;height:${box.height}px;filter:${getComputedStyle(img).filter};flex:none`;
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    host.attachShadow({ mode: "open" }).appendChild(svg);
    img.replaceWith(host);
    window.pictureRoots.push(host.shadowRoot);
  }
  window.pictureRoots = window.pictureRoots.filter((r) => r.host.isConnected);
  const out = new Set();
  const walk = (root) => {
    for (const a of root.getAnimations()) out.add(a);
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  return [...out];
}

// --disable-partial-raster: whole tiles are repainted, so anti-aliased edges never depend on the frames drawn before.
const browser = await chromium.launch({
  args: ["--disable-partial-raster"],
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
});
for (const s of shots) {
  const page = await openCard(browser, s);
  for (const sel of s.clicks || []) {
    // A mouse click (detail 1), not .click(): a keyboard-like click would move the focus and show its ring.
    await page.evaluate(
      (sel) =>
        document
          .querySelector("#root")
          .firstElementChild.shadowRoot.querySelector(sel)
          .dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })),
      sel
    );
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.inlinePictures();
  });
  const box = await page.locator("#root").boundingBox();
  await page.screenshot({
    path: join(work, `${s.file}.png`),
    // `viewport`: the whole page (fullscreen), else the card alone
    ...(s.viewport ? {} : { clip: { x: 0, y: 0, width: s.width + 32, height: Math.ceil(box.height) + 32 } }),
    animations: "disabled",
  });
  keep(join(work, `${s.file}.png`), `${s.file}.png`);
  await page.close();
}

// Records one animated state as a looping GIF (screenshots/<gif.file>.gif) — needs ffmpeg on PATH.
// Every animation is paused and stepped frame by frame, so the GIF is identical whatever the machine's speed
// (the doorbell pictures are inlined first, see inlinePictures: as <img>, getAnimations() did not see them).
async function makeGif(browser, gif, { fps = 20, seconds = 3 } = {}) {
  const page = await openCard(browser, gif);
  await page.waitForTimeout(300);
  const box = await page.locator("#root").boundingBox();
  const clip = { x: 0, y: 0, width: gif.width + 32, height: Math.ceil(box.height) + 32 };
  const dir = mkdtempSync(join(tmpdir(), "db-frames-"));
  const frames = Math.round(fps * seconds);
  for (let i = 0; i < frames; i++) {
    const n = await page.evaluate(
      (t) => {
        const all = window.inlinePictures();
        for (const a of all) {
          a.pause();
          a.currentTime = t;
        }
        return all.length;
      },
      (i * 1000) / fps,
    );
    // An animated state with no animation to step would record frames at the machine's speed again.
    if (!n) throw new Error(`${gif.file}: no animation found to step`);
    await page.screenshot({ path: join(dir, `f${String(i).padStart(3, "0")}.png`), clip });
  }
  await page.close();
  const out = join(work, `${gif.file}.gif`);
  // Halve the retina capture and build a per-clip palette: the colours stay clean and the file stays small. Both are
  // deterministic: the palette is computed from the stepped frames only, and Bayer dithering is an ordered pattern
  // (no random error diffusion), so the same frames give the same GIF.
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-framerate", String(fps), "-i", join(dir, "f%03d.png"),
    "-vf", `scale=${clip.width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
    "-loop", "0", out,
  ]);
  rmSync(dir, { recursive: true });
  keep(out, `${gif.file}.gif`);
}

for (const g of gifs) await makeGif(browser, g);
await browser.close();
rmSync(work, { recursive: true });

if (pageErrors.length) {
  console.error(`\n${pageErrors.length} page error(s) while rendering:`);
  for (const e of pageErrors) console.error(`  ${e}`);
  process.exitCode = 1;
}
