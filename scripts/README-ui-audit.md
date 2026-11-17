# UI Geometry Audit Toolkit

CDP-driven layout QA for the packaged (or dev) app. Catches the classes of
defect that are hard to eyeball: covered controls, off-viewport panels,
unmanaged horizontal overflow, overlapping buttons, and clipped text.

## Prerequisites

- `npm ci` (provides `puppeteer-core`, also a Marp dependency)
- The app running with a remote-debugging port:

```bash
# packaged
open dist/mac-arm64/Omni.app --args --remote-debugging-port=9222
# or dev
ELECTRON_EXTRA_LAUNCH_ARGS="--remote-debugging-port=9222" npm run dev
```

Open the windows you want to audit (Flow is automatic; open Editor / Vault /
Lens from the Flow sidebar). For the state audit, put a short video named
`UITestVideo.mp4` in `<vault>/Library/` so the VideoEditor / player states can
be exercised.

## Run

```bash
node scripts/ui-audit.cjs          # default state, 2-3 viewport sizes per window
node scripts/ui-audit-states.cjs   # interaction states: menus, panels, player, video editor, area select
```

Results print to stdout and are written to `/tmp/omni-ui-audit*.json`.

## What it checks

| Kind                | Meaning                                                      |
| ------------------- | ------------------------------------------------------------ |
| `obstructed`        | A visible control's center hit-tests to an unrelated element |
| `viewport-overflow` | A fixed/absolute control extends past the window edge        |
| `hscroll-unmanaged` | A container scrolls horizontally with no overflow management |
| `button-overlap`    | Two visible buttons intersect (>16px²)                       |
| `text-clip`         | Text overflows its box without ellipsis management           |
| `info`              | A modal is open; only its subtree is audited                 |

## False-positive guards (important)

- **Modal overlays**: when a full-screen high-z overlay is open, background
  elements are _supposed_ to be covered — only the overlay subtree is audited.
- **Floating popovers/dropdowns**: an open menu intentionally covers content
  beneath it; obstruction/overlap by a high-z floating panel is skipped.
- **Ancestor clipping**: elements scrolled out of an `overflow` container are
  not painted at their layout position and are skipped. The guard applies only
  to ancestors **smaller than the viewport** (real scroll panels): a
  viewport-sized `overflow-hidden` wrapper clips at the window edge, so
  controls beyond it are genuinely off-viewport and must be reported (#54).
- **Full-screen scrims**: probe 3 skips only elements covering ≥95% of *both*
  viewport dimensions. A wide-but-short toolbar overflowing the window is a
  real defect, not a scrim (#54).
- **Native input scrolling**: probe 4 excludes `INPUT`/`TEXTAREA` — a long
  value scrolling inside a text field is managed native behavior (#58).

A clean run reports `0` real findings (only `info` lines when modals are open).

## Functional smoke (`npm run smoke`)

`scripts/smoke.cjs` drives the packaged app through 9 assertions (real disk +
DOM): Flow load, storage root, note create/autosave, Saved state, search,
inline rename, on-disk rename, Vault listing, Lens toolbar. The Lens check
asserts button **titles** (not visible labels) so it survives the compact
toolbar below 700px (#54, #58). Results: `/tmp/omni-smoke-results.json`.
