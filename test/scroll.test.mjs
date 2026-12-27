// The page does not move when a card is drawn again (skipped without Chromium, but not in CI): scrolled to its end, it stays
// there, although <ha-card> renders its slot after the card's own layout reads, and the focused button keeps the focus.
// Without the browser's scroll anchoring, which hides the jump in Chromium.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as mock from "../scripts/mock-states.mjs";
import { shots } from "../scripts/screenshot-list.mjs";
import { doorbellCardSource, stringsSource } from "./source.mjs";

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {}
const browser = await chromium?.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}).catch((err) => {
  if (process.env.CI) throw err;
  return null;
});
test.after(() => browser?.close());

// <ha-card> like Home Assistant's (Lit): its slot comes a moment after it enters the page.
const HA_CARD = `customElements.define("ha-card", class extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    this.attachShadow({ mode: "open" }).innerHTML = "<style>:host{display:block;border:1px solid #ddd;overflow:hidden}</style>";
    this.updateComplete = Promise.resolve().then(() => this.shadowRoot.append(document.createElement("slot")));
  }
});`;

test("a redraw keeps the scroll position and the focus", { skip: !browser && "no Chromium" }, async () => {
  for (const tag of ["doorbell-card", "doorbell-mini-card"]) {
    const page = await browser.newPage({ viewport: { width: 500, height: 400 } });
    await page.clock.setFixedTime(new Date(mock.NOW));
    await page.setContent('<!doctype html><body style="margin:0"><div style="height:900px"></div></body>');
    for (const content of [HA_CARD, stringsSource, doorbellCardSource]) await page.addScriptTag({ content });
    const shot = shots.find((s) => s.type === tag && !s.clicks);
    const data = { states: mock.states, entities: mock.entities, devices: mock.devices, config: mock.config };
    const out = await page.evaluate(
      async ({ tag, config, data }) => {
        const frames = async (n) => {
          while (n--) await new Promise(requestAnimationFrame);
        };
        document.scrollingElement.style.overflowAnchor = "none";
        const answer = (map, msg) => structuredClone(map?.[`${msg.type}|${msg.entity_id}`] ?? map?.[msg.type]);
        const el = document.createElement(tag);
        el.setConfig({ type: `custom:${tag}`, ...config });
        el.hass = {
          ...data,
          language: "en",
          locale: { language: "en" },
          themes: {},
          callService: async () => {},
          callApi: async (_method, path) => structuredClone(data.api?.[path.split("?")[0].split("/")[0]]) ?? [],
          callWS: async (msg) => answer(data.ws, msg) ?? {},
          connection: {
            subscribeMessage: async (cb, msg) => {
              const ev = answer(data.subs, msg);
              if (ev !== undefined) cb(ev);
              return () => {};
            },
          },
        };
        document.body.appendChild(el);
        await frames(4);
        window.scrollTo(0, 1e6);
        await frames(2);
        const drawn = el.shadowRoot.querySelector("ha-card").firstElementChild;
        // Drawn again in place: the same node, without the mark that no markup has.
        drawn.setAttribute("data-was", "");
        const control = [...el.shadowRoot.querySelectorAll('button, [tabindex="0"]')].find((c) => c.getClientRects().length);
        control?.focus({ preventScroll: true });
        const state = () => [window.scrollY, el.offsetHeight, el.shadowRoot.activeElement?.outerHTML];
        const before = state();
        el._html = "";
        el._update();
        const redrawn = drawn.isConnected && !drawn.hasAttribute("data-was");
        await frames(4);
        return { redrawn, before, after: state() };
      },
      { tag, config: shot?.config ?? {}, data },
    );
    assert.ok(out.redrawn && out.before[0] > 0, `${tag}: drawn again, on a scrolled page`);
    assert.deepEqual(out.after, out.before, tag);
    await page.close();
  }
});

test("with the classic header, a page scrolled to its end stays there when the card is drawn", { skip: !browser && "no Chromium" }, async () => {
  for (const tag of ["doorbell-card", "doorbell-mini-card"]) {
    const page = await browser.newPage({ viewport: { width: 500, height: 400 } });
    await page.clock.setFixedTime(new Date(mock.NOW));
    await page.setContent('<!doctype html><body style="margin:0"><div style="height:900px"></div></body>');
    for (const content of [HA_CARD, stringsSource, doorbellCardSource]) await page.addScriptTag({ content });
    const shot = shots.find((s) => s.type === tag && !s.clicks);
    const data = { states: mock.states, entities: mock.entities, devices: mock.devices, config: mock.config };
    const out = await page.evaluate(
      async ({ tag, config, data }) => {
        const frames = async (n) => {
          while (n--) await new Promise(requestAnimationFrame);
        };
        document.scrollingElement.style.overflowAnchor = "none";
        const answer = (map, msg) => structuredClone(map?.[`${msg.type}|${msg.entity_id}`] ?? map?.[msg.type]);
        const hass = {
          ...data,
          language: "en",
          locale: { language: "en" },
          themes: {},
          callService: async () => {},
          callApi: async (_method, path) => structuredClone(data.api?.[path.split("?")[0].split("/")[0]]) ?? [],
          callWS: async (msg) => answer(data.ws, msg) ?? {},
          connection: {
            subscribeMessage: async (cb, msg) => {
              const ev = answer(data.subs, msg);
              if (ev !== undefined) cb(ev);
              return () => {};
            },
          },
        };
        const root = document.createElement("div");
        const above = document.createElement("div");
        document.body.replaceChildren(root);
        above.style.height = "900px";
        // A title as long as the row puts the pill on a line of its own, which it leaves to be measured.
        const moved = [];
        for (const width of [300, 400]) {
          for (const title of ["A quite long title", "A title that is really longer", "The longest title a card has ever had here"]) {
            root.style.width = `${width}px`;
            const el = document.createElement(tag);
            el.setConfig({ type: `custom:${tag}`, ...config, illustration: false, title });
            const update = (darkMode) => {
              el.hass = { ...hass, themes: { darkMode } };
            };
            update(false);
            root.replaceChildren(above, el);
            await frames(4);
            window.scrollTo(0, 1e6);
            await frames(2);
            const before = window.scrollY;
            const look = (step) => window.scrollY < before && moved.push([step, width, title.length, before - window.scrollY]);
            update(true);
            look("drawn");
            await frames(2);
            el._fitPill();
            look("measured");
            if (el.style.minHeight) moved.push("height left");
          }
        }
        return { moved, scrolled: window.scrollY > 0 };
      },
      { tag, config: shot?.config ?? {}, data },
    );
    assert.deepEqual(out, { moved: [], scrolled: true }, tag);
    await page.close();
  }
});

test("a drawing in place keeps the nodes and the focus, and binds each listener once", { skip: !browser && "no Chromium" }, async () => {
  const source = readFileSync(new URL("../src/doorbell-card/in-place-redraw.js", import.meta.url), "utf8");
  const code = source.match(/\/\/ ── In-place redraw ──[\s\S]*?rcMorphChildren\(el, next\.content\);\n\};/)[0].replace(/^export /gm, "");
  const page = await browser.newPage();
  await page.addScriptTag({ content: `${code}\nwindow.rc = { rcMorph, rcOn };` });
  const out = await page.evaluate(() => {
    const { rcMorph, rcOn } = window.rc;
    const card = document.body;
    let taps = 0;
    const draw = (rows) => {
      rcMorph(card, rows.map(([id, text]) => `<button data-id="${id}">${text}</button>`).join(""));
      for (const el of card.querySelectorAll("button:not([data-rc-own])")) rcOn(el, "click", () => (taps += 1));
    };
    draw([["a", 1], ["b", 2]]);
    const b = card.querySelector('[data-id="b"]');
    b.focus();
    const own = document.createElement("button");
    own.setAttribute("data-rc-own", "");
    card.append(own);
    draw([["a", 1], ["b", 3]]);
    draw([["c", 0], ["a", 1], ["b", 4]]);
    const focused = document.activeElement === b;
    b.click();
    return { taps, focused, kept: b.isConnected, own: own.isConnected, text: [...card.children].map((el) => el.textContent).join() };
  });
  assert.deepEqual(out, { taps: 1, focused: true, kept: true, own: true, text: "0,1,4," });
  await page.close();
});
