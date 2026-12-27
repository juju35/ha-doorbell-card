// ---------------------------------------------------------------------------
// Styles of the camera: what lies over the picture, fullscreen, recordings
// ---------------------------------------------------------------------------

// HD | SD: the current one raised. Under the title on the card, over the picture in fullscreen.
export const SEG_STYLE = `
  .seg { display: inline-flex; flex: none; padding: 2px; gap: 2px; border-radius: 12px; background: rgba(15,15,22,.55); box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); pointer-events: auto; }
  .seg .opt { all: unset; box-sizing: border-box; font-size: 11px; font-weight: 600; letter-spacing: .02em; line-height: 18px; padding: 0 8px; border-radius: 10px; cursor: pointer; color: rgba(255,255,255,.85); }
  .seg .opt.on { background: #fff; color: #1b1b22; box-shadow: 0 1px 2px rgba(0,0,0,.18); }
  .seg .opt:focus-visible { outline: 2px solid var(--primary-color, var(--db-accent)); outline-offset: 1px; }
  .srow { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .srow .sub { flex: 1 1 auto; min-width: 0; }
  .srow .seg { background: var(--secondary-background-color, rgba(128,128,128,.12)); box-shadow: none; }
  .srow .seg .opt { color: var(--secondary-text-color); }
  .srow .seg .opt.on { background: var(--card-background-color, #fff); color: var(--primary-text-color); }
  .db-banner .srow .seg { background: rgba(255,255,255,.6); box-shadow: inset 0 0 0 1px rgba(45,38,32,.12); }
  .db-banner .srow .seg .opt { color: #5b4a39; }
  .db-banner .srow .seg .opt.on { background: #fff; color: #1b1b22; }
  .db-banner.night .srow .seg { background: rgba(255,255,255,.12); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); }
  .db-banner.night .srow .seg .opt { color: rgba(255,255,255,.85); }
  .db-banner.night .srow .seg .opt.on { background: rgba(255,255,255,.92); color: #1b1b22; }
`;

export const CAMERA_STYLE = `
  /* What the picture shows at the top left, its buttons at the top right, the notes and the two buttons held down at
     the bottom. */
  .cam .tl { position: absolute; top: 8px; left: 8px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; max-width: calc(100% - 16px); pointer-events: none; }
  .cam.on .tl { max-width: calc(100% - 172px); }
  .cam .tr { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px; }
  .glass.vb { width: 30px; height: 30px; padding: 0; justify-content: center; border-radius: 50%; box-sizing: border-box; cursor: pointer; flex: none; font: inherit; }
  .glass.vb .icon { width: 16px; height: 16px; }
  .cam .unzoom { position: absolute; top: 44px; left: 8px; height: 30px; min-width: 46px; justify-content: center; border-radius: 15px; font: inherit; font-size: 13px; font-variant-numeric: tabular-nums; cursor: pointer; }
  .cam .unzoom[hidden] { display: none; }
  /* The second lens of a dual lens camera, under the label: a still picture, the button that folds it, and the pill left
     then (alone too on a picture without room for it: DB_LENS_ROOM). */
  .cam { container-type: inline-size; }
  .lens2 { --l2: min(190px, 36cqw); position: absolute; top: 44px; left: 8px; }
  .lens2[hidden] { display: none; }
  .inset { all: unset; position: relative; display: block; width: var(--l2); box-sizing: border-box; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 9px; cursor: pointer;
           color: rgba(255,255,255,.7); background: #1b1e23; border: 2px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.35); -webkit-tap-highlight-color: transparent; }
  .inset img { pointer-events: none; }
  .inset .icon { visibility: hidden; position: absolute; inset: 0; margin: auto; width: 20px; height: 20px; }
  .lens2:is(.off, .ko) .inset img { visibility: hidden; }
  .lens2:is(.off, .ko) .inset .icon { visibility: visible; }
  .lname { position: absolute; left: 4px; bottom: 4px; max-width: calc(100% - 8px); box-sizing: border-box; padding: 0 8px; border-radius: 999px; font-size: 11px; font-weight: 500; line-height: 17px; color: #fff;
           background: rgba(14,16,20,.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .glass.lfold { position: absolute; top: 4px; left: calc(var(--l2) - 34px); }
  .glass.lpill { display: none; gap: 6px; height: 30px; max-width: 45cqw; box-sizing: border-box; padding: 0 12px 0 9px; border-radius: 15px; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; touch-action: manipulation;
                 user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
  .lpill .icon { flex: none; width: 18px; height: 18px; }
  .lpill span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lens2 button:focus-visible { outline: 2px solid var(--primary-color, var(--db-accent)); outline-offset: 2px; }
  .lens2.folded :is(.inset, .glass.lfold) { display: none; }
  .lens2.folded .glass.lpill { display: inline-flex; }
  @container (max-width: 339px) { .lens2 :is(.inset, .glass.lfold) { display: none; } .lens2 .glass.lpill { display: inline-flex; } }
  .cam[zoomed] .lens2 { margin-top: 36px; }
  .cam .low { position: absolute; left: 8px; right: 8px; bottom: 8px; display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
  .cam .notes { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .cam .notes .glass { min-width: 0; max-width: 100%; box-sizing: border-box; }
  .cam .notes .glass span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cam .banner { font-size: 13px; padding: 5px 12px; }
  .cam .banner .icon { color: #ffb74d; animation: db-shake 1s ease-in-out infinite; transform-origin: 50% 12%; }
  .cam .fdown { margin-right: auto; }
  .cam .banner ~ .fdown { margin-right: 0; }
  .cam .fdown .icon { color: #ffb74d; }
  .live-controls { display: flex; justify-content: space-between; align-items: flex-end; gap: 8px; }
  .live-controls .hold { pointer-events: auto; position: relative; overflow: hidden; box-sizing: border-box; min-width: 0; min-height: 34px; font: inherit; font-size: 12px; line-height: 15px; font-weight: 500; padding: 4px 12px; text-align: left;
                         border-radius: 18px; cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .live-controls .hold .icon { width: 18px; height: 18px; }
  .live-controls .open { margin-left: auto; }
  .live-controls .open .icon { color: #ffb74d; }
  .live-controls .hold.disabled { opacity: .5; cursor: default; }
  .live-controls .hold.busy .icon { animation: db-blink 1s step-end infinite; }
  /* Talking: the microphone in red. Held to open: a ring fills around the button in HOLD_OPEN_MS. */
  .live-controls .talk.on { border-color: rgba(255,82,82,.8); }
  .live-controls .talk.on .icon, .live-controls .talk.held .icon { color: #ff5252; }
  .live-controls .open::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
                                box-shadow: inset 0 0 0 2px #ffb74d; clip-path: inset(0 100% 0 0); }
  .live-controls .open.held::after { animation: db-fill var(--hold, 1s) linear forwards; }
  @keyframes db-fill { to { clip-path: inset(0 0 0 0); } }
  /* Zoomed: the picture alone is scaled, under the buttons. One finger scrolls the page until then. */
  .cam.on { touch-action: pan-x pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .cam[zoomed] { touch-action: none; cursor: grab; }
  .cam[zoomed]:active { cursor: grabbing; }
  .cam > .stream { transform-origin: 0 0; }
  .cam[zoom-ease] > .stream { transition: transform .2s ease-out; }
  /* overlay_timeout: the label and the buttons fade out; the visitor's marks and the two buttons held down stay. */
  .cam :is(.badge, .seg, .tr, .unzoom, .lfold, .lpill) { transition: opacity .3s; }
  .cam[idle] :is(.badge, .seg, .tr, .unzoom, .lfold, .lpill) { opacity: 0; }
  .cam[locked] :is(.lens2, .seg, .tr, .unzoom) { pointer-events: none; }
  /* Fullscreen: the whole picture on black, and the two buttons as an intercom's, large and round, under the thumb. */
  ha-card.pfs { container-type: normal; contain: none; overflow: visible; }
  .cam.full { aspect-ratio: auto; border-radius: 0; background: #000; --sx: max(16px, env(safe-area-inset-left)); --sr: max(16px, env(safe-area-inset-right)); --sy: max(16px, env(safe-area-inset-top)); --sb: max(16px, env(safe-area-inset-bottom)); }
  .cam.full[idle] { cursor: none; }
  .cam.pseudo { position: fixed; inset: 0; z-index: 9999; margin: 0; touch-action: none; }
  .cam.pseudo:popover-open { width: 100%; height: 100%; max-width: none; max-height: none; padding: 0; border: 0; color: inherit; }
  .cam.full .tl { top: var(--sy); left: var(--sx); max-width: calc(100% - 190px); min-height: 40px; gap: 8px; }
  .cam.full .tr { top: var(--sy); right: var(--sr); gap: 8px; }
  .cam.full .vb { width: 40px; height: 40px; }
  .cam.full .vb .icon { width: 21px; height: 21px; }
  .cam.full .tl .glass { font-size: 14px; }
  .cam.full .seg { border-radius: 16px; }
  .cam.full .seg .opt { font-size: 13px; line-height: 28px; padding: 0 12px; border-radius: 14px; }
  .cam.full .unzoom { top: calc(var(--sy) + 48px); left: var(--sx); height: 40px; border-radius: 20px; font-size: 15px; }
  .cam.full .lens2 { --l2: clamp(140px, 26cqw, 320px); top: calc(var(--sy) + 48px); left: var(--sx); }
  .cam.full[zoomed] .lens2 { margin-top: 48px; }
  .cam.full .lfold { left: calc(var(--l2) - 44px); }
  .cam.full .lpill { height: 40px; border-radius: 20px; font-size: 14px; padding: 0 16px 0 12px; }
  .cam.full .lname { font-size: 13px; line-height: 20px; }
  .cam.full .low { left: var(--sx); right: var(--sr); bottom: calc(var(--sb) + 24px); gap: 24px; }
  .cam.full .notes .glass { font-size: 15px; }
  .cam.full .fdown { margin-right: 0; }
  .cam.full .live-controls { justify-content: center; gap: 64px; padding-bottom: 44px; }
  .cam.full .live-controls .hold { width: 76px; height: 76px; padding: 0; border-radius: 50%; justify-content: center; overflow: visible; margin: 0; }
  .cam.full .live-controls .hold .icon { width: 32px; height: 32px; }
  .cam.full .live-controls .hold span { position: absolute; top: calc(100% + 8px); left: 50%; width: 124px; transform: translateX(-50%); text-align: center; font-size: 13px; line-height: 17px; text-shadow: 0 1px 3px rgba(0,0,0,.9); }
  @media (orientation: landscape) {
    .cam.full .tl { top: auto; bottom: var(--sb); }
    .cam.full :is(.unzoom, .lens2) { top: var(--sy); }
    .cam.full .low { left: auto; bottom: var(--sb); align-items: flex-end; }
    .cam.full .live-controls { flex-direction: column; gap: 46px; padding: 0 24px 42px; }
    .cam.full .live-controls .hold { width: 64px; height: 64px; }
    .cam.full .live-controls .hold span { width: 112px; }
    .cam.full .notes { position: fixed; left: 50%; max-width: 40%; bottom: var(--sb); transform: translateX(-50%); }
  }
  /* The recordings: the timeline in its section, the one of a ring in the camera's place. */
  .replay { position: relative; }
  .replay > .vb { position: absolute; top: 8px; right: 8px; }
  .rec { padding-top: 4px; }
  .btn.play-ring { flex: none; padding: 3px 10px 3px 7px; gap: 3px; font-size: 12px; }
`;
