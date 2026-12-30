// The camera's view in Chromium: fullscreen, sound, HD / SD, zoom, fading controls, Frigate, recordings.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { browser, open, skip } from "./live-page.mjs";

after(() => browser?.close());
const RTC = "ha-web-rtc-player";
const tap = (page, sel) => page.evaluate((sel) => $(sel).dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1, clientX: 100, clientY: 100 })), sel);
const live = async (page) => {
  await tap(page, ".cam");
  await page.clock.runFor(100);
};
// Fullscreen as on an iPhone: the browser offers none
const noFullscreen = (page) => page.evaluate(() => void (Element.prototype.requestFullscreen = undefined));

test("live: a tap opens fullscreen, another one leaves it, the same stream goes on; the cross closes", { skip }, async () => {
  const page = await open();
  assert.equal(await page.evaluate(() => !!$('.actions [data-action="open"]')), true);
  await live(page);
  const r = await page.evaluate(() => [...el.shadowRoot.querySelectorAll(".tr button")].map((b) => b.dataset.action).join());
  assert.equal(r, "sound,pip,full,live_close");
  assert.equal(await page.evaluate(() => !!$('.actions [data-action="open"]')), false, "opened by the button held on the picture");
  await noFullscreen(page);
  await tap(page, ".cam");
  await page.clock.runFor(400);
  const full = () =>
    page.evaluate(() => {
      const box = $(".cam").getBoundingClientRect();
      return [$(".cam").classList.contains("full"), box.width === innerWidth && box.height === innerHeight, $(".cam").matches(":popover-open"), sessions.join(), $(".stream db-camera-stream").fitMode];
    });
  assert.deepEqual(await full(), [true, true, true, RTC, "contain"]);
  // The card changes meanwhile: still in fullscreen
  await page.evaluate(() => push({ "binary_sensor.door_motion": st("binary_sensor.door_motion", "on", { device_class: "motion" }) }));
  assert.deepEqual(await full(), [true, true, true, RTC, "contain"]);
  await tap(page, ".cam");
  await page.clock.runFor(400);
  assert.deepEqual(await full(), [false, false, false, RTC, "cover"]);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(50);
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  await page.clock.runFor(50);
  assert.equal((await full())[0], false);
  await tap(page, '[data-action="live_close"]');
  await page.clock.runFor(50);
  assert.deepEqual(await page.evaluate(() => [!!$(".stream"), sessions.at(-1)]), [false, `-${RTC}`]);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("the browser's own fullscreen; the camera gone, it ends", { skip }, async () => {
  const page = await open();
  await live(page);
  await page.locator('[data-action="full"]').click();
  await page.clock.runFor(100);
  assert.deepEqual(await page.evaluate(() => [!!document.fullscreenElement, $(".cam").classList.contains("full"), sessions.join()]), [true, true, RTC]);
  await page.evaluate(() => push({ "camera.door": st("camera.door", "unavailable") }));
  await page.clock.runFor(100);
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.deepEqual(await page.evaluate(() => [el._full, !!$(".cam .none")]), [false, true]);
  await page.close();
});

test("sound: on when opened by a tap, off when always live; the button switches it", { skip }, async () => {
  for (const [config, quiet] of [[{}, false], [{ camera_view: "live" }, true]]) {
    const page = await open(config);
    if (!quiet) await live(page);
    const muted = () => page.evaluate(() => [$(".stream db-camera-stream").muted, $('[data-action="sound"]').title]);
    const titles = { true: "Turn the sound on", false: "Turn the sound off" };
    assert.deepEqual(await muted(), [quiet, titles[quiet]]);
    await tap(page, '[data-action="sound"]');
    assert.deepEqual(await muted(), [!quiet, titles[!quiet]]);
    await page.close();
  }
});

test("a double tap zooms in, and back, without fullscreen; the zoom outlives a redraw", { skip }, async () => {
  const page = await open();
  await live(page);
  await tap(page, ".cam");
  await tap(page, ".cam");
  await page.clock.runFor(500);
  const zoom = () => page.evaluate(() => [$(".cam").classList.contains("full"), $(".unzoom").hidden, $(".unzoom").textContent, $(".stream").style.transform !== ""]);
  assert.deepEqual(await zoom(), [false, false, "2.5×", true]);
  await page.evaluate(() => push({ "binary_sensor.door_motion": st("binary_sensor.door_motion", "on", { device_class: "motion" }) }));
  assert.deepEqual(await zoom(), [false, false, "2.5×", true]);
  await tap(page, ".unzoom");
  assert.deepEqual((await zoom()).slice(1, 2), [true]);
  await page.close();
});

test("the controls fade after overlay_timeout, Hold to open never; 0 keeps them", { skip }, async () => {
  for (const [config, fades] of [[{}, true], [{ overlay_timeout: 0 }, false]]) {
    const page = await open(config);
    await live(page);
    const seen = () => page.evaluate(() => [".tr", '[data-action="hold_open"]'].map((s) => getComputedStyle($(s)).opacity !== "0"));
    assert.deepEqual(await page.evaluate(() => $(".cam").hasAttribute("idle")), false);
    await page.clock.runFor(6000);
    assert.equal(await page.evaluate(() => $(".cam").hasAttribute("idle")), fades);
    await page.waitForTimeout(400);
    assert.deepEqual(await seen(), [!fades, true]);
    await page.close();
  }
});

const reolink = (page) =>
  page.evaluate(() => {
    const cam = (name) => ({ supported_features: 2, friendly_name: name });
    const add = (id) => ({ [id]: { entity_id: id, device_id: "d", platform: "reolink" } });
    push({ "camera.door": undefined, "camera.door_fluent": st("camera.door_fluent", "idle", cam("Fluent")), "camera.door_clear": st("camera.door_clear", "idle", cam("Clear")) }, { entities: { ...hass.entities, ...add("camera.door_fluent"), ...add("camera.door_clear") } });
  });

test("HD / SD: the device's two cameras, HD in fullscreen then back, the choice kept in the browser", { skip }, async () => {
  const page = await open();
  await page.evaluate(() => {
    delete hass.entities["camera.door"];
  });
  await reolink(page);
  await live(page);
  const plays = () => page.evaluate(() => [player()?.entityid, $('.seg .on')?.textContent]);
  assert.deepEqual(await plays(), ["camera.door_fluent", "SD"]);
  await noFullscreen(page);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(100);
  assert.deepEqual(await plays(), ["camera.door_clear", "HD"]);
  assert.equal(await page.evaluate(() => !!$(".cam.full .tl .seg")), true);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(100);
  assert.deepEqual(await plays(), ["camera.door_fluent", "SD"]);
  await tap(page, '.srow [data-quality="hd"]');
  await page.clock.runFor(100);
  assert.deepEqual([await plays(), await page.evaluate(() => localStorage.getItem("doorbell-card-quality"))], [["camera.door_clear", "HD"], "hd"]);
  assert.deepEqual(await page.evaluate(() => calls), []);
  await page.close();
});

test("HD / SD: the camera's own select, put back on the way out of fullscreen", { skip }, async () => {
  const page = await open();
  await page.evaluate(() => {
    hass.callService = async (_domain, _service, data) => {
      calls.push(data.option);
      push({ [data.entity_id]: { ...hass.states[data.entity_id], state: data.option } });
    };
    push({ "select.door_quality": st("select.door_quality", "SD", { options: ["HD", "SD"] }) }, { entities: { ...hass.entities, "select.door_quality": { entity_id: "select.door_quality", device_id: "d", platform: "tapo" } } });
  });
  await live(page);
  await noFullscreen(page);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(100);
  assert.equal(await page.evaluate(() => $(".cam.full .seg .on").textContent), "HD");
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(100);
  assert.deepEqual(await page.evaluate(() => calls), ["HD", "SD"]);
  await page.close();
});

const frigate = (page, state = "idle") =>
  page.evaluate((state) => {
    window.RTCPeerConnection = class {
      addTransceiver() {}
      close() {}
    };
    window.sockets = [];
    window.WebSocket = class {
      constructor(url) {
        this.url = url;
        sockets.push(this);
      }
      close() {}
    };
    push(
      { "camera.porch": st("camera.porch", state, state === "idle" ? { supported_features: 2, camera_name: "porch", client_id: "nas", friendly_name: "Porch" } : {}) },
      { entities: { ...hass.entities, "camera.porch": { entity_id: "camera.porch", device_id: "f", platform: "frigate" } }, devices: { ...hass.devices, f: { id: "f", name: "Porch", area_id: "porch" } } },
    );
  }, state);

test("Frigate: its sub-stream in SD; without it, Home Assistant's player; unavailable, the doorbell's own camera", { skip }, async () => {
  const page = await open({ camera: "camera.porch" });
  await frigate(page);
  await live(page);
  const plays = () => page.evaluate(() => [player()?.source?.stream ?? player()?.entityid, $(".seg .on")?.textContent, $(".fdown")?.textContent.trim() ?? null, $(".cam").classList.contains("full")]);
  assert.deepEqual(await plays(), ["camera.porch", "HD", null, false]);
  await tap(page, '[data-quality="sd"]');
  await page.clock.runFor(100);
  assert.deepEqual(await plays(), ["porch_sub", "SD", null, false]);
  assert.match(await page.evaluate(() => sockets.at(-1).url), /^wss:.*\/api\/frigate\/nas\/webrtc\/api\/ws\?src=porch_sub$/);
  assert.equal(await page.evaluate(() => !!$('[data-action="talk"]')), false, "no microphone through Frigate's own stream");
  await page.evaluate(() => sockets.at(-1).onmessage({ data: '{"type":"error"}' }));
  await page.clock.runFor(100);
  assert.equal((await plays())[0], "camera.porch");
  // Frigate goes down in fullscreen: the doorbell's own camera, in place, and back
  await noFullscreen(page);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(100);
  await frigate(page, "unavailable");
  await page.clock.runFor(100);
  assert.deepEqual(await plays(), ["camera.door", undefined, "Frigate unavailable", true]);
  await frigate(page);
  await page.clock.runFor(100);
  assert.deepEqual((await plays()).slice(2), [null, true]);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("Frigate unavailable without another camera: said in the picture's place", { skip }, async () => {
  const page = await open({ camera: "camera.porch", controls_from: false });
  await frigate(page, "unavailable");
  assert.equal(await page.evaluate(() => $(".cam .none").textContent), "Frigate unavailable");
  await page.close();
});

const media = (page) =>
  page.evaluate(() => {
    window.browsed = 0;
    window.HTMLMediaElement.prototype.play = async function () {
      window.played = this.src;
    };
    const file = (name) => ({ title: name, media_content_id: `media-source://media_source/local/door/2026-11-13/${name}`, media_class: "video", media_content_type: "video/mp4", can_play: true, can_expand: false });
    hass.ws["media_source/browse_media"] = (m) => {
      browsed++;
      return /door$/.test(m.media_content_id)
        ? { children: [{ title: "2026-11-13", media_content_id: `${m.media_content_id}/2026-11-13`, can_expand: true, can_play: false }] }
        : { children: [file("08-15-00_08-15-40.mp4"), file("10-42-10_10-43-00.mp4")] };
    };
    hass.ws["media_source/resolve_media"] = (m) => ({ url: `/media/${m.media_content_id.split("/").at(-1)}` });
    hass.config = { time_zone: "UTC" };
    push({ "event.door_ding": st("event.door_ding", "2026-11-13T10:42:00.000Z", hass.states["event.door_ding"].attributes, 5) });
  });

test("recordings: a ring is watched in the camera's place, one without says so; the timeline unfolds", { skip }, async () => {
  const page = await open({ recordings: "/media/door" });
  await media(page);
  await page.evaluate(() => {
    const at = (s) => ({ s, a: { event_type: "ring" }, lu: 0 });
    hass.ws["history/history_during_period"] = () => ({ "event.door_ding": [at("2026-11-13T08:15:30.000Z"), at("2026-11-13T09:30:00.000Z")] });
    el.setConfig({ ...el._config });
  });
  await page.clock.runFor(200);
  const rows = () => page.evaluate(() => [...el.shadowRoot.querySelectorAll(".hist-row")].map((r) => r.lastElementChild.textContent.trim()));
  assert.deepEqual(await rows(), ["Watch", "Not filmed", "Watch"]);
  assert.equal(await page.evaluate(() => !!$("db-recordings")), false, "nothing drawn before it is asked for");
  await tap(page, '.hist-row:last-child [data-action="replay"]');
  await page.clock.runFor(200);
  // The ring at 08:15:30, 30 s into its recording: played from 5 s before
  const r = await page.evaluate(() => {
    const p = $(".replay db-recordings");
    return [!!$(".cam"), played, p._from, getComputedStyle(p.shadowRoot.querySelector(".strip")).display, $('.hist-row:last-child [data-action="replay"]').getAttribute("aria-pressed")];
  });
  assert.deepEqual(r, [false, "https://ha.test/media/08-15-00_08-15-40.mp4", 25, "none", "true"]);
  // Drawn again: the same player
  await page.evaluate(() => {
    window.first = $(".replay db-recordings");
    push({ "binary_sensor.door_motion": st("binary_sensor.door_motion", "on", { device_class: "motion" }) });
  });
  assert.equal(await page.evaluate(() => $(".replay db-recordings") === first), true);
  await tap(page, '[data-action="replay_close"]');
  assert.equal(await page.evaluate(() => !!$(".cam img")), true);
  await tap(page, '[data-section="recordings"]');
  await page.clock.runFor(200);
  assert.equal(await page.evaluate(() => $(".rec db-recordings").shadowRoot.querySelectorAll(".clip").length), 2);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("recordings: Reolink's are found by themselves, a ring plays as a stream; a filter, the storage, the keyboard, one row on a phone", { skip }, async () => {
  const page = await open({}, { width: 360 });
  await page.evaluate(() => {
    const dir = (title, id) => ({ title, media_content_id: `media-source://reolink/${id}`, can_expand: true });
    const file = (from, to, what) => {
      const s = (t) => t.replace(/:/g, "");
      const at = (t) => t.split(":").reduce((a, b) => a * 60 + Number(b), 0);
      return { title: `${from} 0:00:${String(at(to) - at(from)).padStart(2, "0")} ${what}`, media_content_id: `media-source://reolink/FILE|E|0|sub|x.mp4|20261113${s(from)}|20261113${s(to)}`, can_play: true, media_class: "video" };
    };
    const tree = {
      "": [{ ...dir("Door", "CAM|E|0"), thumbnail: "/api/camera_proxy/camera.door" }],
      "/CAM|E|0": [dir("Low resolution", "RES|E|0|sub")],
      "/RES|E|0|sub": [dir("2026/11/13", "DAY|E|0|sub|2026|11|13")],
      "/DAY|E|0|sub|2026|11|13": [file("08:15:00", "08:15:40", "Person"), file("10:41:50", "10:42:30", "Vehicle")],
    };
    hass.ws["media_source/browse_media"] = (m) => ({ children: tree[m.media_content_id.replace("media-source://reolink", "")] ?? [] });
    hass.ws["media_source/resolve_media"] = () => ({ url: "/api/reolink/hls/E/t/master.m3u8", mime_type: "application/x-mpegURL" });
    // A browser that does not play these streams by itself: Home Assistant's player does
    HTMLMediaElement.prototype.canPlayType = () => "";
    hass.config = { time_zone: "UTC" };
    hass.devices = { d: { ...hass.devices.d, primary_config_entry: "E" } };
    hass.entities = { ...hass.entities, "sensor.door_sd_storage": { entity_id: "sensor.door_sd_storage", device_id: "d", platform: "reolink" } };
    push({ "sensor.door_sd_storage": st("sensor.door_sd_storage", "63", { unit_of_measurement: "%" }) });
  });
  await page.clock.runFor(200);
  await tap(page, '[data-section="recordings"]');
  await page.clock.runFor(200);
  const r = await page.evaluate(() => {
    const rec = $(".rec db-recordings");
    const q = (s) => [...rec.shadowRoot.querySelectorAll(s)];
    for (const i of q(".ctl ha-icon")) i.style.cssText = "display:block;width:22px;height:22px";
    const tops = new Set(q(".ctl button:not([hidden])").map((b) => Math.round(b.getBoundingClientRect().top)));
    const all = q(".clip").length;
    q('[data-trig="person"]')[0].click();
    return [all, q(".clip").length, q(".stor")[0].textContent.trim(), tops.size, rec._clip.id.includes("|sub|")];
  });
  assert.deepEqual(r, [2, 1, "63%", 1, true]);
  const full = await page.evaluate(() => {
    const rec = $(".rec db-recordings");
    let n = 0;
    rec._full = () => n++;
    const press = (o) => rec.shadowRoot.querySelector(".stage").dispatchEvent(new KeyboardEvent("keydown", { key: "f", bubbles: true, composed: true, cancelable: true, ...o }));
    press({ ctrlKey: true });
    press({});
    return n;
  });
  assert.equal(full, 1);
  // The ring of 10:42, played as a stream in the camera's place, alone
  await tap(page, '[data-action="replay"]');
  await page.clock.runFor(300);
  const ring = await page.evaluate(() => {
    const p = $(".replay db-recordings");
    const hls = p.shadowRoot.querySelector("ha-hls-player");
    return [hls?.url, getComputedStyle(p.shadowRoot.querySelector('[data-act="next"]')).display];
  });
  assert.deepEqual(ring, ["/api/reolink/hls/E/t/master.m3u8", "none"]);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("recordings: none, for the administrators only, or off: no section and nothing asked", { skip }, async () => {
  for (const config of [{}, { recordings: false }, { recordings: "/media/door", recordings_admin_only: true }]) {
    const page = await open(config);
    await media(page);
    await page.evaluate(() => push({}, { user: { is_admin: false } }));
    await page.evaluate(() => void (browsed = 0));
    await page.clock.runFor(700000);
    assert.deepEqual(await page.evaluate(() => [browsed, !!$('[data-section="recordings"]')]), [0, false]);
    await page.close();
  }
});

test("the mini card folded back: the live view stops", { skip }, async () => {
  const page = await open({}, { tag: "doorbell-mini-card" });
  await tap(page, ".zoom");
  await live(page);
  assert.equal(await page.evaluate(() => sessions.join()), RTC);
  await tap(page, ".zoom");
  await page.clock.runFor(100);
  assert.equal(await page.evaluate(() => sessions.join()), `${RTC},-${RTC}`);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("Escape closes every popup, and the fullscreen that covers the page, also after a first popup", { skip }, async () => {
  const page = await open();
  const pressEscape = async () => {
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    await page.clock.runFor(600);
  };
  for (let i = 0; i < 2; i++) {
    await tap(page, '.actions [data-action="open"]');
    assert.equal(await page.evaluate(() => !!$(".modal")), true);
    await pressEscape();
    assert.equal(await page.evaluate(() => !!$(".modal")), false);
  }
  await noFullscreen(page);
  await live(page);
  await tap(page, '[data-action="full"]');
  await pressEscape();
  assert.equal(await page.evaluate(() => el._full), false);
  await page.close();
});

test("the browser's fullscreen: a double click opens it once; closed while it opens, the browser's ends too", { skip }, async () => {
  const page = await open();
  await live(page);
  const state = async () => {
    await page.waitForTimeout(400);
    await page.clock.runFor(100);
    return page.evaluate(() => [!!el._full, !!document.fullscreenElement]);
  };
  await page.evaluate(() => {
    $('[data-action="full"]').click();
    $('[data-action="full"]').click();
  });
  assert.deepEqual(await state(), [true, true]);
  await tap(page, '[data-action="full"]');
  assert.deepEqual(await state(), [false, false]);
  await page.evaluate(() => {
    $('[data-action="full"]').click();
    push({ "camera.door": st("camera.door", "unavailable") });
  });
  assert.deepEqual(await state(), [false, false]);
  await page.close();
});

test("always live, taken out of the page and put back: one zoom, and the controls still fade", { skip }, async () => {
  const page = await open({ camera_view: "live" });
  const r = await page.evaluate(() => {
    let zooms = 0;
    const { prototype } = el._zoomIn.constructor;
    const { _zoomAt } = prototype;
    prototype._zoomAt = function (...args) {
      zooms++;
      return _zoomAt.apply(this, args);
    };
    for (let i = 0; i < 2; i++) {
      el.remove();
      document.body.append(el);
    }
    $(".cam").dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: -20, clientX: 50, clientY: 150, bubbles: true, composed: true, cancelable: true }));
    return zooms;
  });
  assert.equal(r, 1);
  await page.clock.runFor(6000);
  assert.equal(await page.evaluate(() => $(".cam").hasAttribute("idle")), true);
  await page.close();
});

test("fullscreen while the page closes up under it: the stream goes on, then stops if the card stays out of sight", { skip }, async () => {
  const page = await open();
  await page.evaluate(() => {
    window.IntersectionObserver = class {
      constructor(cb) {
        window.io = (on) => cb([{ isIntersecting: on }]);
      }
      observe() {}
      disconnect() {}
    };
    el._observer = undefined;
    el.remove();
    document.body.append(el);
  });
  await noFullscreen(page);
  const kept = [RTC];
  await live(page);
  await tap(page, '[data-action="full"]');
  await page.evaluate(() => io(false));
  await page.clock.runFor(4000);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(100);
  assert.deepEqual(await page.evaluate(() => sessions), kept);
  await page.evaluate(() => io(true));
  await page.clock.runFor(4000);
  assert.deepEqual(await page.evaluate(() => sessions), kept);
  // Once more, and this time the card is really gone
  await tap(page, '[data-action="full"]');
  await page.evaluate(() => io(false));
  await page.clock.runFor(4000);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(3100);
  assert.deepEqual(await page.evaluate(() => sessions), [RTC, `-${RTC}`]);
  await page.close();
});

test("auto_hide: not while the live view is on or a button held; hidden once done", { skip }, async () => {
  for (const camera_view of ["snapshot", "live"]) {
    const page = await open({ auto_hide: true, auto_hide_duration: 1, camera_view });
    const motion = (on) => page.evaluate((on) => push({ "binary_sensor.door_motion": st("binary_sensor.door_motion", on, { device_class: "motion" }) }), on);
    await motion("on");
    // Hidden until now: the browser says that the card is on screen in its own time, not in the clock's
    await page.waitForFunction(() => el._offscreen === false);
    await page.clock.runFor(100);
    if (camera_view === "snapshot") await live(page);
    await page.evaluate(() => $('[data-action="talk"]').dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, button: 0 })));
    await motion("off");
    await page.clock.runFor(3000);
    const state = () => page.evaluate(() => [!!el.hidden, talks.join()]);
    assert.deepEqual(await state(), [false, "on"]);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup")));
    await page.clock.runFor(100);
    if (camera_view === "snapshot") {
      assert.deepEqual(await state(), [false, "on,off"], "still watched");
      await tap(page, '[data-action="live_close"]');
      await page.clock.runFor(100);
    }
    assert.deepEqual(await state(), [true, "on,off"]);
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

test("Frigate: a browser that refuses the sound plays without it, and the button says so", { skip }, async () => {
  const page = await open({ camera: "camera.porch", frigate: { player: "frigate" } });
  await frigate(page);
  await live(page);
  const sound = () => page.evaluate(() => [$("db-frigate-player").muted, $('[data-action="sound"]').title]);
  assert.deepEqual(await sound(), [false, "Turn the sound off"]);
  await page.evaluate(async () => {
    window.plays = [];
    HTMLMediaElement.prototype.play = async function () {
      plays.push(this.muted);
      if (!this.muted) throw new DOMException("no", "NotAllowedError");
    };
    $("db-frigate-player")._play();
  });
  await page.clock.runFor(100);
  assert.deepEqual([await sound(), await page.evaluate(() => plays)], [[true, "Turn the sound on"], [false, true]]);
  await page.close();
});

test("Live once the stream shows; Connecting before its first frame and when it drops (juju35/ha-camera#127)", { skip }, async () => {
  const page = await open();
  await live(page);
  const label = async () => {
    await page.clock.runFor(50);
    return page.evaluate(() => $(".cam .badge").textContent);
  };
  assert.equal(await label(), "Connecting…");
  await page.evaluate(() => {
    window.video = player().querySelector("video");
    Object.defineProperty(video, "readyState", { value: 4 });
    player().dispatchEvent(new Event("load", { bubbles: true, composed: true }));
  });
  assert.equal(await label(), "Live");
  await page.evaluate(() => video.dispatchEvent(new Event("emptied")));
  assert.equal(await label(), "Connecting…");
  await page.evaluate(() => video.dispatchEvent(new Event("playing")));
  assert.equal(await label(), "Live");
  assert.equal(await page.evaluate(() => sessions.join()), RTC, "the same session");
  await page.close();
});

// A second lens on the door's device: Tapo's telephoto, or UniFi Protect's package camera
const twoLenses = async (page, platform = "tapo_cameras", id = "camera.door_tele", translation_key = "telephoto") => {
  await page.evaluate(
    ({ platform, id, translation_key }) => {
      const own = (e, more = {}) => ({ [e]: { ...hass.entities["camera.door"], entity_id: e, platform, ...more } });
      push({ [id]: st(id, "idle", { ...hass.states["camera.door"].attributes, friendly_name: "Second" }) }, { entities: { ...hass.entities, ...own("camera.door"), ...own(id, { translation_key }) } });
    },
    { platform, id, translation_key },
  );
  await page.clock.runFor(100);
};
const lenses = (page) =>
  page.evaluate(() => ({
    large: player()?.entityid ?? $("img[data-cam]")?.dataset.cam,
    inset: $(".inset")?.offsetWidth ? $(".lname").textContent : null,
    pill: $(".lpill")?.offsetWidth ? $(".lpill").title : null,
  }));

test("dual lens camera: the other lens a still picture over the picture, swapped by a tap, folded by its button", { skip }, async () => {
  let page = await open();
  await twoLenses(page);
  const wide = { large: "camera.door", inset: "Tele", pill: null };
  const tele = { large: "camera.door_tele", inset: "Wide", pill: null };
  assert.deepEqual(await lenses(page), wide, "on the snapshot too");
  await tap(page, ".inset");
  assert.deepEqual(await lenses(page), tele);
  assert.deepEqual(await page.evaluate(() => sessions), [], "a tap on it opens no live view");
  await tap(page, ".inset");
  await live(page);
  const inset = await page.evaluateHandle(() => $(".inset"));
  await tap(page, ".inset");
  await page.clock.runFor(100);
  assert.deepEqual(await lenses(page), tele);
  assert.equal(await page.evaluate(() => sessions.filter((s) => s === "ha-web-rtc-player").length - sessions.filter((s) => s === "-ha-web-rtc-player").length), 1, "one stream");
  assert.equal(await page.evaluate((b) => b === $(".inset"), inset), true);
  // Its picture taken again, never while it is folded
  const src = () => page.evaluate(() => el._lens2._timer !== null);
  assert.equal(await src(), true);
  await noFullscreen(page);
  await tap(page, '[data-action="full"]');
  await page.clock.runFor(100);
  await tap(page, ".lfold");
  assert.deepEqual([await lenses(page), await src()], [{ ...tele, inset: null, pill: "Show Wide" }, false]);
  // Held: the lenses swap, still folded
  await page.evaluate(() => $(".lpill").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, pointerId: 1 })));
  await page.clock.runFor(600);
  await page.evaluate(() => $(".lpill").dispatchEvent(new PointerEvent("pointerup", { bubbles: true, composed: true, pointerId: 1 })));
  await tap(page, ".lpill");
  await page.clock.runFor(100);
  assert.deepEqual(await lenses(page), { ...wide, inset: null, pill: "Show Tele" });
  await tap(page, ".lpill");
  assert.deepEqual(await lenses(page), wide);
  assert.equal(await page.evaluate(() => $(".cam").classList.contains("full")), true);
  await page.evaluate(() => el.remove());
  assert.equal(await src(), false);
  assert.deepEqual(page.errors, []);
  await page.close();
  page = await open({ second_lens: false });
  await twoLenses(page);
  assert.deepEqual(await lenses(page), { large: "camera.door", inset: null, pill: null });
  await page.close();
});

test("the package camera of a UniFi Protect doorbell is its second lens; another camera is set with second_lens", { skip }, async () => {
  let page = await open();
  await twoLenses(page, "unifiprotect", "camera.a_door_package_camera", null);
  assert.deepEqual(await lenses(page), { large: "camera.door", inset: "Parcels", pill: null });
  await page.close();
  page = await open({ second_lens: "camera.garden" }, { width: 300 });
  await page.evaluate(() => push({ "camera.garden": st("camera.garden", "idle", hass.states["camera.door"].attributes) }));
  // Too narrow for its picture: a tap on the button swaps
  assert.deepEqual(await lenses(page), { large: "camera.door", inset: null, pill: "Show Lens 2" });
  await tap(page, ".lpill");
  assert.deepEqual(await lenses(page), { large: "camera.garden", inset: null, pill: "Show Lens 1" });
  await page.close();
});

test("hold to talk: another finger let go does not end it, its own does; swapping the lenses closes the microphone", { skip }, async () => {
  const page = await open();
  await twoLenses(page);
  await live(page);
  const fire = (type, pointerId, sel) =>
    page.evaluate(({ type, pointerId, sel }) => void (sel ? $(sel) : window).dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, pointerId })), { type, pointerId, sel });
  const talks = () => page.evaluate(() => talks.join());
  await fire("pointerdown", 1, ".talk");
  await fire("pointerup", 2);
  assert.equal(await talks(), "on");
  await fire("pointerup", 1);
  await page.clock.runFor(50);
  assert.equal(await talks(), "on,off");
  await fire("pointerdown", 1, ".talk");
  await page.evaluate(() => el._swapLens());
  assert.equal(await talks(), "on,off,on,off");
  await page.close();
});

test("out of fullscreen, the page is where it was", { skip }, async () => {
  for (const native of [true, false]) {
    const page = await open({ show_details: false, show_history: false, show_actions: false });
    await live(page);
    if (!native) await noFullscreen(page);
    await page.evaluate(() => {
      // Safari puts nothing back by itself
      document.scrollingElement.style.overflowAnchor = "none";
      document.body.insertAdjacentHTML("afterbegin", '<div style="height:2000px"></div>');
      scrollTo(0, 1e6);
    });
    const y = [await page.evaluate(() => scrollY)];
    for (const on of [true, false]) {
      await page.evaluate((on) => el._toggleFull(on), on);
      await page.clock.runFor(100);
      y.push(await page.evaluate(() => scrollY));
    }
    assert.ok(y[1] < y[0], "the page closed up");
    assert.equal(y[2], y[0], String(native));
    await page.close();
  }
});

test("the lenses are read once per registry, however many cameras; the second one's words are not written again", { skip }, async () => {
  const page = await open();
  await twoLenses(page, "unifiprotect", "camera.door_package_camera", null);
  const r = await page.evaluate(async () => {
    let reads = 0;
    const own = { ...hass.entities };
    for (let i = 0; i < 12; i++) own[`camera.u${i}`] = { entity_id: `camera.u${i}`, device_id: `u${i}`, platform: "unifiprotect" };
    const entities = new Proxy(own, { ownKeys: (t) => (reads++, Reflect.ownKeys(t)) });
    push({}, { entities });
    const first = reads;
    let writes = 0;
    new MutationObserver((l) => (writes += l.length)).observe($(".lens2"), { subtree: true, childList: true, characterData: true, attributeFilter: ["title"] });
    for (let i = 0; i < 10; i++) push({ "camera.door_package_camera": { ...hass.states["camera.door_package_camera"], last_updated: String(i) } });
    await Promise.resolve();
    return { first, again: reads - first, writes };
  });
  assert.ok(r.first < 10, `the whole registry read ${r.first} times`);
  assert.deepEqual([r.again, r.writes], [0, 0]);
  await page.close();
});
