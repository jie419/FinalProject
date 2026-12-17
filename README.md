# Trash Bins, Come Back!

Why is it so hard to find a street trash bin in Taipei, and what would fix it?

**Live site:** https://jie419.github.io/FinalProject/
**Design (Figma wireframe):** https://www.figma.com/design/x4oJRCNQHnO7JgRwzOzmaY/Trash-Bins--Come-Back--%E2%80%93-Wireframe

INST630 Final Project by You-Jie Fan


## About the project

Taipei removed most of its street trash bins: the city's location data went from 1,811 bins in 2020 to 661 in 2026. The city says people dumped household trash in them. But residents and tourists, especially anyone holding a finished bubble tea, are left carrying their trash.

This website validates that feeling with data, and helps readers report the problem to Taipei's 1999 citizen hotline.

## What you can do on the site

1. **See the change.** An animated map shows Taipei's street bins in 2020 and 2026.
2. **Explore the map.** Tap a district to zoom in and see its business districts, the walking time to the nearest bin today, and how many bins we suggest adding.
3. **Read the charts.** Four charts (swipe or use the arrows) show the official count, every district's loss, the longest walks, and busy places vs. walking time.
4. **Play the game.** Pick a district, a business district and a character, then walk a real street route to the nearest bin. Compare it with the walk after adding our suggested bins.
5. **Report it.** One button copies a short message and opens the 1999 website.

## How the numbers work

- **Walking time** = straight-line distance × 1.3 (detours) ÷ 72 m per minute (average walking speed).
- **Goal:** 9 in 10 spots in every business district are within a 5-minute walk of a bin, and the bins can hold one bubble-tea cup per visitor.
- **Result:** about 193 more bin sets (about 546 if bins are emptied only 4 times a day). Even then, Taipei would have 854 street bins, under half of the 2020 total (47%).

All data is processed in advance with Python and saved as JSON. Full methods and limits are on the [About the data](https://jie419.github.io/FinalProject/about_data.html) page.

## Built with

| Library | Used for |
|---|---|
| [Chart.js](https://www.chartjs.org/) 4.5.1 | The four charts |
| [Swiper](https://swiperjs.com/) 11 | Swiping between charts |
| [Anime.js](https://animejs.com/) 4.3.6 | Landing map animation, text reveal, map zoom |
| [Leaflet](https://leafletjs.com/) 1.9.4 | The game's street map |

External services: [FOSSGIS OSRM](https://routing.openstreetmap.de/) walking routes (API request in the game), Esri World Street Map tiles, © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, Google Fonts (Noto Sans TC, Noto Serif TC).


## Data sources

- Taipei City Department of Environmental Protection, [Pedestrian trash bin locations](https://data.gov.tw/dataset/121355) (data.gov.tw, 2026)
- National Center for High-performance Computing, SciDM: archived copy of the same list (Nov 2020)
- Department of Information and Tourism, Taipei: monthly visitor survey (Jul 2025 – Jul 2026)
- Taipei EPB: bin size (120 L per box, 2015) and how often bins are emptied (2026)


## Project structure

```
index.html          Main page
about_data.html     Sources, methods and limits
css/style.css       All styles
js/                 One file per part of the page (data, landing, story, map, charts, model, game, report, ui)
data/               JSON data and the Taipei district map (SVG)
images/             Game characters and district landmarks
```

To run it locally, open the folder in VS Code and use Live Server (the page loads JSON files, so it needs a local server).

## AI acknowledgement

Following the course policy (ACM guidelines), this project used AI tools:

- **Claude (Anthropic):** I initially wrote a structure by myself. However, for presenting the outcome I imagined, Claude helped rewrite the HTML, CSS and JavaScript. Claude also cleaned the data and built the calculation methods in Python and explained each library and taught me how to use it.
- **Gemini (Google):** generated the raccoon and runner characters and the 12 district landmark images.

**My own work:** the whole website UX concept; sketches for the UI layout, polished with Claude's support; decisions on data cleaning and modeling; the visual direction; and reviewing and testing every change.
