# Mobile space optimization — second pass

Scope: spacing and sizes only, below 640px. Shared toolbar is 52px (formerly 70px),
with 44px menu/language touch targets. Dashboard heading is 20px; main/card/grid
padding and margins are reduced. The analytics placeholder minimum height is 160px.
The ttchop2 foundation, colors, fonts, gradients, badges, hierarchy and pipeline are unchanged.
Desktop/tablet rules are unchanged. Channel selection retains its existing internal
horizontal scroller for many channels; the page itself does not overflow.

## Measured browser evidence

Playwright, loaded fonts, disposable QA account and persisted channel (two-line name),
viewport at scrollY=0. Positions are getBoundingClientRect().top in CSS pixels.
These are layout measurements, not business analytics.

| Viewport | Avatar before | Avatar after | Analytics before | Analytics after |
| --- | ---: | ---: | ---: | ---: |
| 375×667 | 175.984375 | 127.1875 | 374.765625 | 317.96875 |
| 360×640 | 175.984375 | 127.1875 | 374.765625 | 317.96875 |
| 390×844 | 175.984375 | 127.1875 | 374.765625 | 317.96875 |
| 1440×900 | 299.03125 | 299.03125 | 597.8125 | 597.8125 |
| 1280×578 | 299.03125 | 299.03125 | 597.8125 | 597.8125 |

Before: /root/.cache/ttchop3-space-before/compact.json on vps-projects.
Preview: /root/.cache/ttchop3-space-preview/compact.json on vps-projects.
Screenshots in the same directories: compact-WIDTHxHEIGHT.png.
Final Hosting verification uses /root/.cache/ttchop3-space-live/.

## Verification

- npm test: 23 passed; emulator-only rules test skipped here.
- npm run test:rules: separate demo-ttchop3 emulator test passed.
- npm run build and npm run format:check passed.
- Full npm run test:live against preview passed, including three hierarchy levels,
  mobile menus, desktop/short-window navigation, pipeline scope, Auth, persistence,
  data isolation, project actions and disposable-data cleanup.
- qa/dashboard.mjs now includes 375×667 and asserts avatar <130px, analytics <320px,
  Tasks heading entirely above the fold, 60px avatars, no page overflow, three-language
  toolbar fit with 44px controls, platform badge containment and initial marker.
- Existing many-channel fixture checks keyboard access/internal scrolling without page overflow.

Analytics and Tasks remain honest SOON placeholders. No new functionality or metrics.
Deploy scope: firebase deploy --project ttchop3 --only hosting --non-interactive.
No Firestore/Storage rules deployment; no generation-service calls.
