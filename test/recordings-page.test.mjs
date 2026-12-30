// The recordings' player in Chromium: what is drawn again, and what the page does, when something changes (skipped without Chromium).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";

const { chromium } = await import("playwright").catch(() => ({}));
const browser = await chromium?.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}).catch(() => null);
after(() => browser?.close());
const skip = !browser && "no Chromium";

const open = async () => {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.errors = [];
  page.on("pageerror", (err) => page.errors.push(err.message));
  const js = readFileSync(new URL("../dist/doorbell-card.js", import.meta.url), "utf8");
  await page.route("http://card.test/**", (route) => route.fulfill(route.request().url().endsWith("/card.js") ? { contentType: "text/javascript", body: js } : { contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.goto("http://card.test/");
  await page.evaluate(() => {
    for (const tag of ["ha-icon", "ha-card"]) customElements.define(tag, class extends HTMLElement {});
  });
  await page.addScriptTag({ url: "/card.js", type: "module" });
  await page.evaluate(async () => {
    const root = "media-source://media_source/local/x";
    const today = new Date();
    const iso = (by) => {
      const d = new Date(today);
      d.setDate(d.getDate() + by);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const two = (n) => String(n).padStart(2, "0");
    window.count = 60;
    window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.hass = {
      states: {},
      entities: {},
      callWS: async ({ media_content_id: id }) => {
        if (!id) return { value: [] };
        await wait(40);
        if (id === root) return { children: [0, -1].map((by) => ({ title: iso(by), can_expand: true, media_content_id: `${root}/${iso(by)}` })) };
        return { children: Array.from({ length: count }, (_, i) => ({ title: `${two(Math.floor(i / 6))}:${two((i % 6) * 10)}:00 - ${two(Math.floor(i / 6))}:${two((i % 6) * 10)}:40`, can_play: true, media_class: "video", media_content_id: `${id}/${i}` })) };
      },
    };
    document.body.innerHTML = '<div style="height:900px"></div>';
    window.el = document.createElement("db-recordings");
    el.setup({ sources: ["a", "b"].map((key) => ({ key, title: key, path: root, dayFormat: "", fileFormat: "" })), lang: "en", t: (k) => k, options: { autoplay: false } });
    el.hass = hass;
    document.body.append(el);
    window.$ = (s) => el.shadowRoot.querySelector(s);
    await wait(300);
    // What is written in the player while `act` runs: [writes, nodes added]
    window.written = async (act) => {
      const seen = [];
      const watch = new MutationObserver((list) => seen.push(...list));
      watch.observe(el.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true });
      await act();
      await wait(60);
      seen.push(...watch.takeRecords());
      watch.disconnect();
      return [seen.length, seen.reduce((n, m) => n + [...m.addedNodes].filter((x) => x.localName === "button").length, 0)];
    };
  });
  return page;
};

test("nothing is written while nothing changes; a recording chosen or one that comes leaves the others, the focus and the scroll", { skip }, async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const out = {};
    out.states = await written(() => {
      for (let i = 0; i < 20; i++) el.hass = { ...hass, states: { "sensor.x": { state: String(i) } } };
    });
    out.idle = await written(() => {
      for (let i = 0; i < 20; i++) el._drawPlayer();
    });
    const strip = $(".strip");
    strip.scrollLeft = 0;
    const clip = el.shadowRoot.querySelectorAll(".clip")[2];
    clip.focus({ preventScroll: true });
    out.chosen = (await written(() => clip.click()))[1];
    out.kept = [clip.isConnected, clip.classList.contains("sel"), el.shadowRoot.activeElement === clip, strip.scrollLeft, el.shadowRoot.querySelectorAll(".sel").length];
    strip.scrollLeft = 900;
    count++;
    out.came = (await written(() => el._loadDays(true)))[1];
    out.scroll = [strip.scrollLeft, el.shadowRoot.querySelectorAll(".clip").length];
    return out;
  });
  assert.deepEqual(r, { states: [0, 0], idle: [0, 0], chosen: 0, kept: [true, true, true, 0, 2], came: 1, scroll: [900, 61] });
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("the page stays where it is while another day or another camera is read", { skip }, async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const out = [];
    for (const sel of ['[data-act="day"]:not([disabled])', '[data-act="cam"][data-key="b"]']) {
      scrollTo(0, document.documentElement.scrollHeight);
      await wait(50);
      const from = scrollY;
      let low = from;
      $(sel).click();
      for (let i = 0; i < 20; i++) {
        await wait(20);
        low = Math.min(low, scrollY);
      }
      out.push([from > 300, low === from, scrollY === from, el.style.minHeight]);
    }
    return out;
  });
  assert.deepEqual(r, [
    [true, true, true, ""],
    [true, true, true, ""],
  ]);
  await page.close();
});
