# Posture Tracker

My personal app to track posture week by week. It runs on the iPhone as a home-screen app (PWA).

- Photos **never leave the phone**. No server, no account.
- Pose detection runs on the phone (MediaPipe Pose Landmarker).
- **Not a medical device. No diagnosis.**

## What it does

| Part | What you get |
|---|---|
| Weekly check | Voice-guided photos (10 s timer, 3 photos per view, median value), plumb line, grid, ghost of the baseline photo, level check |
| Fix points | Drag any point, with a zoom circle. Auto and fixed points are both saved |
| Stickers mode | Tap coloured stickers (ASIS, PSIS, C7…) for pelvic tilt and true CVA. No stickers = "not measured" |
| Noise rule | Changes under ±3° / ±1 cm are grey. "Improved" or "worse" needs 2 weeks in a row |
| Tests | Squat (with live camera lines), ankle knee-to-wall, Thomas, wall angel, planks, glute bridge, pain 0–10. The list is editable |
| Exercises | Daily checklist from the physio, streak, photo/video note per exercise |
| Progress | Compare (side by side, slider, ghost blend), charts with noise band and trend |
| Report | One-page image / PDF for the physio, "Copy for Claude" text + JSON |
| Backup | One zip file with all photos and data. Restore on any phone |
| Reminder | Calendar file (.ics) with a weekly event |

## Run it on a computer

```bash
npm install
npm run dev        # open the printed address
npm test           # unit tests for all the math
npm run build      # production build in dist/
```

End-to-end test (phone-sized Chromium with a fake camera):

```bash
npm i -D playwright && npx playwright install chromium
npm run build && npm run preview     # terminal 1
npm run e2e                          # terminal 2
```

## Deploy to GitHub Pages

Every push to `main` runs the tests, builds, and deploys (`.github/workflows/deploy.yml`).

One-time step in GitHub: **Settings → Pages → Source: "GitHub Actions"**.

A **private** repo needs a paid GitHub plan for Pages. On the free plan, make the repo public
(the code is public then, your photos are not: they only exist on your phone).

The address is `https://<user>.github.io/posture-tracker/`.

## Install on the iPhone

1. Open the address in **Safari**.
2. Tap **Share** → **Add to Home Screen**.
3. Open the app from the home screen. Allow the camera and motion sensor when asked.
4. Do the first weekly check while you are online. The pose model (30 MB) is saved on the phone. After that the app works offline.

## Backup (important)

Photos and data live only in the app's storage on the phone. iOS can delete this in rare cases, and deleting the app icon deletes it for sure.

- **Settings → Back up everything**: saves one `.zip` file. Put it in iCloud Drive / Files.
- **Settings → Restore**: loads a backup. It replaces everything on the phone.
- Do a backup after every weekly check. The home screen reminds you after 14 days.

The zip contains `data.json` plus `photos/*.jpg` and `media/*`.

## How the numbers are calculated

All math is in `src/lib/` and is unit tested in `tests/`.

- `geometry.ts`: angles, median, trend line.
- `metrics.ts`: posture metrics. Distances are in cm, scaled by body height in the photo (ear to ankle = 89% of height), so the camera distance does not change them.
- `noise.ts`: the noise rule.
- `stickers.ts`: finds a sticker by colour near your tap, and follows it into the other photos.
- `movement.ts`: squat and forward-bend analysis from video.
- `summary.ts`: weekly summary text and the Claude export.

Signs: forward = `+`. For front/back photos, `+` = the right side is higher / shifted to your right.

## How accurate is it?

| Measure | Week-to-week accuracy |
|---|---|
| Ankle test, hold times, pain | very good (you measure them yourself) |
| Forward head angle | about ±2–3° |
| Distances (plumb line, height differences) | about ±1 cm |
| Pelvic tilt (stickers) | about ±3–5° (sticker placement varies) |
| Knee hyperextension | about ±3–5° |

These are estimates. Do 3 checks in the first week, then use **Settings → Learn my own noise** to measure your real noise.
Numbers from this app do not match other apps. Only compare this app with itself.

## Project layout

```
src/lib/        pure logic (tested)
src/screens/    one file per screen
src/components/ camera, point editor, chart
public/models/  MediaPipe pose models (heavy for photos, full for video)
tests/          unit tests + sample photo fixtures
e2e/            end-to-end smoke test
```

The test photo in `tests/fixtures/` is a public MediaPipe sample image.
