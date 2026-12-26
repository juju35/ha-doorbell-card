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
Any feature or bug fix on the camera view (streams, fullscreen, zoom, controls over the image, gestures, pan & tilt, sound,
picture in picture, recordings timeline) made in one of them is carried over to the other four **in the same session, without being asked**:
- **ha-camera**: the card and the Cameras panel: a grid of live streams, fullscreen, pan & tilt — `src/home-camera-card/` (`card.js`, `tile-zoom.js`, `tile-idle.js`, `player-popup.js`, `recordings.js`, `recordings-source.js`)
- **ha-baby-monitor-card**: one camera, live, with fullscreen and pan / tilt; the camera's own quality select, or Frigate's sub-stream — `src/baby-monitor-card.js`, `src/shared/video-zoom.js`, `src/shared/video-idle.js`, `src/shared/recordings.js`, `src/shared/recordings-source.js`
- **ha-second-home**: the cameras of the panel's Security card: still pictures refreshed every 10 s, a Live button on the big one for the Frigate cameras, no fullscreen (Home Assistant's dialog plays the others) — `src/second-home-panel/` (`camera-zoom.js`, `camera-frigate.js`, `panel.js`, `tabs.js`, `recordings.js`, `recordings-source.js`)
- **ha-security-panel**: the cameras of the panel's overview and Cameras tab: live streams, fullscreen, pan & tilt, copied from ha-camera — `src/security-panel/camera/` (`wall.js`, `zoom.js`, `styles.js`, `entity-discovery.js`, `frigate.js`)
- **ha-doorbell-card** (this repo): the doorbell's camera, live after a tap or always, with fullscreen, Hold to talk and Hold to open, a ring's recording; no pan & tilt nor siren — `src/doorbell-card/` (`camera-view.js`, `camera-styles.js`, `live-player.js`, `camera-streams.js`, `frigate.js`, `video-zoom.js`, `video-idle.js`, `recordings.js`, `recordings-source.js`, `ring-clips.js`)

1. Before coding, look for the same code or the same bug in the other four (attach or clone `juju35/<repo>` when it is missing).
2. Port what makes sense there, adapted to what the repo has: same option names, defaults, gestures and wording. The code is
   **copied, not shared** (the repos stay independent), with the repo's own prefix.
3. One branch and one PR per repo, each with its own version, CHANGELOG entry, tests, translations and README. The ported PRs
   refer to the original issue in full (`juju35/ha-camera#149`), so that it is not closed by the wrong repo.
4. Something that cannot apply (no live stream, no fullscreen…) is not forced in: say so, and why, in the original PR.
5. The original issue is closed by its own repo's PR; the reply to the reporter lists the versions of the five repos.

## Conventions
- Prefer YAML over UI configuration; keep configurations minimal; test iteratively.
- Keep `ha-*` repos **independent**: no shared/factored code across repos — duplication is fine.
- English-only README and screenshots; mock/neutral data in any published screenshot.
- Call it the **Marketplace** (Home Assistant 2026.11), not HACS, in docs, issue comments
  and user replies.
- Reply to GitHub issues in the **language of the issue / reporter**, not French by default.
