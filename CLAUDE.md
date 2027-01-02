# Repository guide for agents

## Commits
- Write every commit message in **English**, following **Conventional Commits**:
  `type(scope): subject` — types: `feat`, `fix`, `chore`, `docs`, `style`, `refactor`,
  `perf`, `test`, `build`, `ci`, `revert`. Subject in imperative mood, lower case,
  no trailing period, ≤ 72 chars.
- Author identity must be **juju35** (`juju35 <julienstephan29@gmail.com>`), never an assistant identity.
- Messages are checked by **commitlint** (Conventional Commits) via the pre-commit
  `commit-msg` hook; run `pre-commit install` once so the hook is active locally.
- **External contributions**: add the contributor as a commit **co-author** (their GitHub
  noreply address) **only** when they supplied a patch/PR or a translation — never for a
  mere idea or feature issue.
- Keep history clean and linear: small, focused commits, one logical change each.
- `main` is protected by a ruleset: **squash-merge only**, the commit message is the PR
  **title + description** (not the commit list, so the screenshots bot's commits never
  reach `main`); tags follow a `v*` ruleset.

## Before opening a PR — run the checks locally
CI mirrors these; running them first avoids round-trips:
```sh
pre-commit run -a
npx --yes jscpd@5.4.2 .
npm run check
node --test test/*.test.mjs
```

## Releasing — how it works here
**No merge publishes a release**, a `feat` or a `fix` included: a release is started by hand only, with the Release
workflow (`gh workflow run release.yml`), when the maintainer asks for it. It publishes the version of `main` if it
has no tag yet. The notes
gather the CHANGELOG sections of every version since the previous tag.
`release-notes.sh` opens them with a call for support (Buy Me a Coffee, a star): never write these in the CHANGELOG.
**Never create a tag by hand.**
`dist/` is **not** committed — the bundle is built in CI and attached to the release.

The `Version consistency` check (validate.yml) requires the **same version in every place**,
or the release fails.

## Bumping the version
This is a **CARD** repo. A bump is complete only when **every** file below
carries the new version, updated together in one commit:
1. `CHANGELOG.md` → add a "## X.Y.Z - YYYY-MM-DD" section at the top (`### Features` | `Fixes` | `Performance` | `Maintenance`).
2. `package.json` → `"version": "X.Y.Z"`.
3. `package-lock.json` → run `npm install` so its version matches (CI checks it).
- Bump rule: `fix` → patch, `feat` → minor, breaking change → major.
- **Bump only when what users install changes** (shipped code, translations, assets of the
  release). CI, workflows, tests, screenshots, README, lint config, CLAUDE.md: no bump, no
  CHANGELOG entry, no version in the title (e.g. `ci: …`, `docs: …`, `test: …`, `chore: …`).
- A change that waits for the next version goes under `## Unreleased` at the top of the changelog, without a
  bump; the next bump turns that heading into its own `## X.Y.Z - YYYY-MM-DD` section.
- A bumping PR/commit title carries the version in parentheses, e.g. `feat: new option (X.Y.Z)`.

## README layout
- Header order: H1, then the badge row, then the repo's **own logo** centered under the badges —
  `<p align="center"><img src=".../images/icon.svg" width="120"></p>`.
- Keep the call for support under the logo (the Buy Me a Coffee button and a star, short): the Marketplace hides the badge row.
- **Brand logos**: right after the own logo, a centered `<p align="center">` row of the
  supported brands’ logos
  (`images/*.png|svg`), each linking to the brand site where relevant.
- Keep image `width`/`height` bounded so it doesn't render oversized (HACS/Marketplace).
- The README is consumed by the **homeassistant-projects** showcase site at build — keep its
  structure intact. Keep the **Marketplace** install section (badge/button, "Settings →
  Marketplace → Add from link", `/local/community/` resources) and the **Buy Me a Coffee**
  link; the public description must not mention the author's city.

## Supported integrations
This builds on other Home Assistant integrations, so keep the `## Supported integrations` section (title verbatim) listing the HA integrations it works on top of, with a link to each.

## Source layout
- `src/strings/` holds ES modules (entry `src/strings/index.js`); `src/doorbell-card/` holds ES modules (entry `src/doorbell-card/index.js`), concatenated in the order of the entry file by `scripts/bundle.mjs` (called by `scripts/build.mjs`) into the classic script the card ships as: import lines removed, `export` keywords dropped. Modules share one scope, so keep top-level names unique across modules; a new module must be listed in the entry file.
- Translations: one file per language in `i18n/<lang>.js` (`export default { … };`), gathered by the table file next to them and rebuilt into a single object literal at build for `scripts/i18n-split.mjs`.
- Tests evaluate the bundle (`test/source.mjs`), not a source file.
- `npm run build` ends with `scripts/minify.mjs` (esbuild): what is released and captured is minified, never the sources or what the unit tests read.

## Translations
- English is the source. Keep every language in sync when a user-facing string changes.
- Languages to keep in sync: en, fr, de, es, it, nl, pt, pl, sr, sr-Latn, ro, da, sv, bg, ru, uk, hu, sk, cs, sl, lv, el (no Irish or Maltese).
- Card UI strings are split per language by `scripts/i18n-split.mjs`; the non-English outputs are generated — **do not hand-edit them**; a CI check fails if the split is stale.

## Screenshots — do not edit or commit them by hand
The Screenshots workflow regenerates them on the PR branch and commits them as the
`juju35-screenshots[bot]` GitHub App, so the PR checks re-run on that commit by themselves.
Comparison is exact. They are English, with light/dark twins, neutral/mock data, and never
real family names. **One GIF per distinct animation/state/variant** (not one per repo).
No capture that serves no purpose: every file in `screenshots/` is shown in the README, and the README shows only captures the scripts render — `scripts/check_screenshots.py` (pre-commit hook `screenshots-used`, run in CI) fails otherwise. A capture no longer shown is removed from the screenshot list and deleted; a new one is added to the README with its twin. Tests on `screenshots/` flag only orphan files, never a capture just listed and not rendered yet (the workflow commits it after the first push).

## Cards — UX & rendering
- Check rendering under **WebKit/Safari** (a `subgrid`-at-`:hover` bug has bitten before).
- New card or visual rework: **propose design options to choose from** before implementing.
- Visual editor: a mini-card's editor also exposes the **full-card options its expanded view
  uses** (README marks them "both"); complex options (lists/objects) stay **YAML-only**,
  flagged in the README.

## Camera features and fixes — five repos, one behavior
**ha-camera**, **ha-baby-monitor-card**, **ha-second-home**, **ha-security-panel** and **ha-doorbell-card** each have their own camera view, and they must behave alike.
Any feature or bug fix on the camera view (streams, Frigate, fullscreen, zoom, controls over the image, gestures, pan & tilt, sound,
picture in picture, recordings timeline) made in one of them is carried over to the other four **in the same session, without being asked**.

This section is **word for word the same in the five repos**: change it in all five or in none. The same sum five times means it is (`main`):
```sh
for r in ha-camera ha-baby-monitor-card ha-second-home ha-security-panel ha-doorbell-card; do
  gh api "repos/juju35/$r/contents/CLAUDE.md" -H "Accept: application/vnd.github.raw" | awk '/^## /{p=/^## Camera features/} p' | md5sum
done
```

### Where the code is
- **ha-camera** — the card and the Cameras panel: a grid of live streams, fullscreen, pan & tilt; where most features start. `src/home-camera-card/`: `card.js`, `mini-card.js`, `player-popup.js`, `play-watch.js`, `tile-zoom.js`, `tile-idle.js`, `dual-lens.js`, `talk.js`, `entity-discovery.js`, `snapshot-helpers.js`, `frigate.js`, `frigate-events.js`, `frigate-timeline.js`, `recordings.js`, `recordings-all.js`, `recordings-source.js`; the panel in `src/home-camera-panel/`
- **ha-security-panel** — the overview and the Cameras tab, copied from ha-camera. `src/security-panel/camera/`: `wall.js`, `play-watch.js`, `zoom.js`, `idle.js`, `dual-lens.js`, `talk.js`, `entity-discovery.js`, `helpers.js`, `styles.js`, `frigate.js`, `events.js`, `timeline.js`, `recordings.js`, `recordings-all.js`, `recordings-source.js`
- **ha-baby-monitor-card** — one camera, live, with fullscreen and pan & tilt. `src/baby-monitor-card.js`; `src/shared/`: `baby.js` (Frigate and its native camera), `play-watch.js`, `video-zoom.js`, `video-idle.js`, `dual-lens.js`, `talk.js`, `recordings.js`, `recordings-source.js`
- **ha-doorbell-card** — the doorbell's camera, live after a tap or always, Hold to talk and Hold to open, a ring's recording. `src/doorbell-card/`: `camera-view.js`, `camera-styles.js`, `live-player.js`, `play-watch.js`, `camera-streams.js`, `frigate.js`, `video-zoom.js`, `video-idle.js`, `dual-lens.js`, `recordings.js`, `recordings-source.js`, `ring-clips.js`
- **ha-second-home** — the cameras of the Security card: the large one live (both of two), copied from ha-security-panel, the others still pictures. `src/second-home-panel/camera/`: `wall.js`, `play-watch.js`, `zoom.js`, `idle.js`, `dual-lens.js`, `talk.js`, `entity-discovery.js`, `helpers.js`, `styles.js`, `frigate.js`; beside it `camera-frigate.js`, `panel.js`, `tabs.js`, `recordings.js`, `recordings-all.js`, `recordings-source.js`

Not in the rule, as they only embed Home Assistant's player without controls of their own: **ha-3d-printer-card** and **ha-mower-card** (`ha-camera-stream`),
**ha-workshop-panel** (a `picture-entity` card). A bug of the stream itself (kept through a redraw, stopped off screen, two sessions for one camera) is looked for there too.

A repo that gets a camera view of its own (a live player with controls, fullscreen or recordings), new or not, joins the five: this section goes into its
CLAUDE.md, and its line into the others'. To find one, search the sources of clones for `ha-camera-stream|ha-web-rtc-player|ha-hls-player|webrtc/api/ws`:
GitHub's code search misses repos, so no result there proves nothing.

### What is the same everywhere
- Options, by name and default, where a repo has them: `fullscreen_quality` (`hd`), `hide_overlay`, `optical_zoom`, `second_lens` (found by itself), `recordings`, `recordings_admin_only` (`false`), `controls_from` (found by itself), `live_permission`, `live_ask_again` (`false`),
  `frigate.player` (`auto`), `frigate.sd_stream` (`{camera}_sub`), `frigate.instance`. In the settings of ha-second-home and
  ha-security-panel, Frigate's are `frigate_player` and `frigate_sd_stream`; the native camera and the instance are found by themselves.
- Live view on permission (`live_permission`): an entity whose `on` alone allows the live view, and only after a press; off, missing, unknown or
  unavailable, no stream is asked, the one that plays stops, and it takes a new press once the permission is back.
- Live view asked again (`live_ask_again`): the page hidden closes the live view, picture in picture included, and it waits for a press; an answer that
  comes meanwhile starts nothing. Scrolling changes nothing.
- Zoom: pinch, or double tap for 2.5×, up to 5×; the zoom level goes back to the whole image.
- *Live* is said once the stream plays, never before: *Connecting…* (or the spinner, in ha-security-panel and ha-second-home) until its first frame and whenever it drops,
  told by the player (`play-watch.js`, the same in the five). A still picture is never called live.
- Optical zoom: − slider + with the arrows, or alone without them; − and + only when the camera does not tell its level.
- Hold to talk (`talk.js`): the microphone is open while the button is held, whatever the other fingers do; it shows only when the camera takes one over
  WebRTC, on an HTTPS page, and the camera's sound comes on with it.
- Dual lens cameras (`dual-lens.js`): one lens large and live, the other a **still picture** over it, never a second stream. A tap swaps them, − folds it into a
  button; under 340 px the button alone. This browser remembers it, by the camera's first lens.
- While Frigate is unavailable, its native camera stands in; without one, the image says so.
- The controls that fade out come back with the next touch, which does nothing else.
- Out of fullscreen, the page is scrolled where it was (`…KeepScroll`, `…GoFull`, beside the zoom).

### What differs on purpose — do not "align" it
| | Where | Why |
| --- | --- | --- |
| `overlay_timeout` is `5`, not `0` | ha-doorbell-card | the visitor's face comes first; Hold to talk and Hold to open stay |
| `camera_view`, `live_on_tap`, Hold to open, a ring's recording | ha-doorbell-card only | a doorbell's own |
| Hold to talk with its label, among the buttons that never fade | ha-doorbell-card | a visitor is waiting for an answer |
| UniFi Protect's package camera is the second lens | ha-doorbell-card | the parcels, on a doorbell |
| No pan & tilt, optical zoom, light, tracking nor siren over the image | ha-doorbell-card | a doorbell does not move |
| No `hide_overlay`, `optical_zoom`, `second_lens`, `live_permission` nor `live_ask_again` | ha-second-home, ha-security-panel | options written in YAML, in the cards |
| No `fullscreen_quality` setting: always `hd` | ha-security-panel, ha-second-home | a setting less |
| No `overlay_timeout`: `camera_names: auto` hides the names and the buttons after 5 s | ha-second-home | one setting for the large camera and the still ones |
| Always SD on the card, no HD / SD switch there; a camera without a stream asked every 10 s, not every second | ha-second-home | a second home often has a slow link |
| The camera stops behind Home Assistant's dialog of it | ha-second-home | one stream at a time on a slow link |
| Frigate's events | ha-camera, ha-security-panel only | the others show one camera, or a summary |
| Reolink's marks and controls over the image (detections, battery, Wi-Fi, manual recording, patrol, guard position, quick replies, warning before the siren, camera settings) | ha-camera, ha-security-panel, ha-second-home only | the two cards show one camera and only what they need of it |
| `tap: snapshot`: a thumbnail's picture enlarged, with its source and age and no stream before *See live* | ha-camera's mini card only | the only view that shows dated pictures alone; elsewhere the camera is live, or a tap asks for it |
| `photo_on_tap`: no picture asked before a press on *Photo*, which goes with the page | ha-camera only | its thumbnails are the pictures asked by themselves; the two other cards show one camera |
| In fullscreen, a swipe or the arrow keys go to the next camera | ha-camera, ha-security-panel, ha-second-home only | one camera on the two cards |

A new difference is written here in the PR that makes it; one that is not in this table is a bug.

### How to carry a change over
1. Before coding, look for the same code or the same bug in the other four (attach or clone `juju35/<repo>` when it is missing), open PRs included.
2. Port what makes sense there, adapted to what the repo has: same option names, defaults, gestures and wording. The code is
   **copied, not shared** (the repos stay independent), with the repo's own prefix.
3. A copied module brings what it relies on: every text it reads, in the 22 languages, its styles, and its tests.
4. A defect found while porting or reviewing a copy is looked for in the original and in the other copies, and fixed there too.
5. Try each repo in a browser, not only the first: a tap, a double tap, Escape, fullscreen in and out, a redraw while live, the page hidden, the card scrolled away.
6. One branch and one PR per repo, each with its own version, CHANGELOG entry, tests, translations and README. The ported PRs
   refer to the original issue in full (`juju35/ha-camera#149`), so that it is not closed by the wrong repo.
7. Each PR says, for **each of the other four**, what was done: ported (with its PR), not affected (checked), or not applicable and why. A repo left out of that list was forgotten.
8. The original issue is closed by its own repo's PR; the reply to the reporter lists the versions of the five repos.

## Conventions
- Prefer YAML over UI configuration; keep configurations minimal; test iteratively.
- Keep `ha-*` repos **independent**: no shared/factored code across repos — duplication is fine.
- English-only README and screenshots; mock/neutral data in any published screenshot.
- Call it the **Marketplace** (Home Assistant 2026.11), not HACS, in docs, issue comments
  and user replies.
- Reply to GitHub issues in the **language of the issue / reporter**, not French by default.
