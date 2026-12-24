# RIPTIDE

AI that spots rip currents on a beach camera, predicts which swimmer is about to enter one, and warns people in time.
Team The Paradise, VIT Vellore, Goa Buildathon ’27.

## Run it

```powershell
python E:\goa\riptide-demo\server.py --lan
```

Open http://localhost:8791. Phones on the same Wi-Fi scan the QR code on the page. Windows may ask to allow Python on private networks. Leave out `--lan` if you don't need phones. Needs only Python 3.

No Python? Open `riptide-demo/console.html`. It is the whole console in one file, without phones on other devices.

## Host it on Vercel

Import this repository at https://vercel.com/new and press **Deploy**. Leave every setting as it is: `vercel.json` already points to `riptide-demo/`, and there is nothing to build. Every push to `main` then updates the site.

The hosted site has the console, game, video test and accuracy test. Alerts on *other* phones need a server that stays running, which Vercel's static hosting doesn't have, so use `server.py --lan` on stage. On the hosted site, alerts reach the phone page only in another window of the same browser.

## On stage (about 3 minutes)

1. Put a spare phone on the judges' table: scan the QR code, choose **The warning pole**. Turn its volume up and stop its screen from sleeping.
2. **Spot the rip game.** Let a judge race the detector.
3. **Run the 45-second demo.** Captions tell the story. Turn **Sound** on first, start the demo, then press **Full screen** (Esc to leave). Slow laptop? Turn **VFX** off.
4. Have a judge scan the QR code, choose **A tourist's phone** and pick a language. Press **Send a swimmer into the rip**.
5. If they ask "does it really work?", press **Try your own video**, or open the accuracy test linked at the bottom.

## What is real and what is simulated

| Real, running now | Simulated or planned |
|---|---|
| Rip detection from the camera picture (`vision.js`) | The beach, waves, people and lifeguards (`sim.js`) |
| Path prediction and the early warning | Swimmer positions: these come from the simulator until YOLO tracking is built |
| Phone, wristband and pole alerts over Wi-Fi | WhatsApp, the ESP32 pole and a real wristband |
| Live wave, tide and wind data from Open-Meteo | The rip-strength formula: a concept, not validated |
| Alerts in 5 languages | The Claude agent: this prototype uses fixed rules |

## Before you present

- Ask native speakers to check the Konkani and Marathi alerts in `alerts.js`. They are drafts.
- Test the detector on real surf video. All accuracy numbers so far are from simulated beaches.
- Get permission before filming people on a beach.
- After changing any script, run `python riptide-demo/build_single.py` to refresh `console.html`.

## Deck sources

- 639 rescues, 8 deaths and 164 at Calangute in 2024: [The Goan](https://thegoan.net/goa-news/at-least-53-beachgoers-rescued-monthly-last-year/124578.html), [Gomantak Times](https://www.gomantaktimes.com/news/goa/this-is-how-2024-unfolded-for-drishti-marine-lifesavers-in-goa)
- 1.08 crore visitors in 2025: [Goa Tourism](https://goatourism.gov.in/blog-list/goa-records-strong-and-sustained-growth-in-tourist-arrivals-2025-figures-reflect-continued-momentum/)
- Triton and Aurus: [ThePrint](https://theprint.in/india/goa-using-ai-powered-robots-to-save-lives-on-beaches/1357176)
- Rip forecasts for 175 Indian beaches: [INCOIS research report](https://odis.incois.gov.in/documents/Reports/ResearchPublications/RP_2025_20260107124009.pdf), forecast page at mosdac.gov.in/rip
- Optical flow for rips (RipViz): [arXiv 2302.12983](https://ar5iv.labs.arxiv.org/html/2302.12983)

The current deck is the "(cyberpunk)" file. Earlier versions of the deck and site are kept only on the original laptop.

## Measured accuracy (simulated beaches, 24 December 2026)

| | Rips found | False alarms | Median time to detect |
|---|---|---|---|
| Normal camera, clips 0–119 | 60 of 60 | 0 of 60 | 2.3 s |
| Harsh camera (heavy noise, shaking), clips 200–319 | 59 of 60 | 0 of 60 | about 3.7 s |

A simple "looks dark" rule found the same rips but raised a false alarm on every one of the 60 decoy clips. The first version of the detector found 0 of 60 with the harsh camera; stabilisation and noise-robust scoring fixed that, tuned on separate clips. The page's own harsh test uses clips 0–119, so its numbers can differ slightly.
