# SolarScope ☀🌍🪐

**Live day & night map, Earth seen from the Sun, and the whole Solar System — in one interactive page.**

Open it: **https://gokaran-shukla.github.io/solarscope/**

No build step, no server, no API keys. Everything is computed in your browser from published astronomical algorithms, so it works offline and for any date.

## Install as an app

SolarScope is an installable app (PWA, progressive web app). Once installed it has its own icon, opens in its own window and **works offline**.

| Device | How |
|---|---|
| **Android** (Chrome) | Tap **⬇ Install app** at the top of the page, or menu ⋮ → *Install app* |
| **iPhone / iPad** (Safari) | Share button → *Add to Home Screen* (the ⬇ Install app button shows these steps) |
| **Windows / Mac / Linux** (Chrome, Edge) | Click **⬇ Install app**, or the install icon in the address bar |
| **Mac** (Safari 17+) | File → *Add to Dock* |

Long-press (Android) or right-click (desktop) the app icon to jump straight to any of the four views.

## Views

| View | What you get |
|---|---|
| **🗺 Day & Night** | World map with the live terminator; civil, nautical and astronomical twilight bands; subsolar and sublunar points; Sun and Moon ground tracks (±12 h); city lights on the night side. Four map projections. Zoom and pan; hover anywhere for Sun altitude, azimuth and local solar time. |
| **🌍 Globe** | 3D globe you can spin with inertia. One-click *view from the Sun*, *night side*, *view from the Moon*, poles and your own location. Optional "follow the Sun" mode. |
| **☀ Solar System** | True heliocentric positions of all 8 planets + Pluto. Top, tilted and edge-on 3D views, log / √ / true distance scales, orbits with perihelion and aphelion, trails, spin axes, asteroid and Kuiper belts, Earth's equinox/solstice points, and the live Sun–Earth distance in AU, km and light-minutes. Click a planet for details; double-click to follow it. |
| **🪐 Planets** | Every planet lit from the Sun's true direction, with its real pole orientation and rotation (IAU). Includes a day & night map of every planet, subsolar point, season and solar longitude Lₛ, sunlight intensity, the Sun's apparent size, and local solar time under the cursor. Saturn's rings cast and receive shadows. |

**Pin any place** (click the map, search a city, type `lat, lon`, or use your location) to get sunrise, sunset, solar noon, day length, golden hours, every twilight phase, a Sun-altitude chart for the day and a daylight chart for the year.

**Time machine:** play forwards or backwards from real time up to 25 years per second, step by hour or day, sweep ±1 year with the scrubber, or type any date. Times can be shown in your time zone, in UTC, or as apparent solar time at the pin.

**Share:** the URL always holds the current view, time and pin. The 🔗 button copies it.

## Keyboard

`Space` play/pause · `←/→` ±1 h (`Shift` ±1 day, `Alt` ±10 min) · `↑/↓` speed · `R` reverse · `N` live · `1–4` views · `F` full screen · `?` help

## Accuracy

| Quantity | Method | Typical error |
|---|---|---|
| Sun position, equation of time, distance | NOAA / Meeus, *Astronomical Algorithms* ch. 25 | ≈ 0.01°; equinoxes within ~2 min |
| Sunrise / sunset / twilight | Numerical root-finding on the Sun's altitude (−0.833°, −6°, −12°, −18°) | < 1 min (no local terrain) |
| Moon position & phase | Meeus ch. 47, main periodic terms | ≈ 0.3° |
| Planet positions | JPL *Approximate Positions of the Planets* (Standish), Keplerian elements | arcminutes for 1800–2050; less accurate outside that range |
| Planet poles & rotation | IAU WGCCRE 2015 report | — |

Spot checks against known events: the March 2024 equinox comes out at 03:04 UTC (actual 03:06); Mars–Earth distance at the January 2025 opposition is 0.644 AU (actual 0.642); Saturn's 2025 equinox and Uranus's 2007 equinox both land at Lₛ = 180° / 0°.

Planet surfaces other than Earth's are illustrative procedural textures, not imagery. Coastlines come from Natural Earth via [world-atlas](https://github.com/topojson/world-atlas).

## Run locally

```bash
git clone https://github.com/Gokaran-Shukla/solarscope
cd solarscope
open index.html          # or: python3 -m http.server and visit localhost:8000
```

## Structure

```
index.html          layout
css/style.css       styling (responsive, works on phones)
js/astro.js         astronomy engine (Sun, Moon, planets, rotation, seasons, sunrise/sunset)
js/core.js          state, time engine, formatting, shared panels and charts
js/earthviews.js    day & night map and 3D globe
js/orrery.js        solar system view
js/planets.js       per-planet illuminated globes and day & night maps
js/main.js          wiring, controls, URL state, keyboard
js/cities.js        ~200 cities for search and night lights
manifest.webmanifest, sw.js, icons/   installable app + offline support
vendor/             d3 v7, topojson-client
data/world.js       Natural Earth coastlines and borders
```

## Author

**Gokaran Shukla** — computational condensed matter physicist

[GitHub](https://github.com/Gokaran-Shukla) · [Website](https://gokaran-shukla.github.io) · [Google Scholar](https://scholar.google.com/citations?user=ChR9ktYAAAAJ) · [ORCID](https://orcid.org/0000-0001-9332-3332)
