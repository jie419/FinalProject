// game.js — "How fast can you throw away your trash?"
// Step 1: the reader picks a place and a character (raccoon = walk, runner = run).
// Step 2: the map appears, 3-2-1, and the character follows a real walking route (OpenStreetMap)
//         to the nearest street bin; the map follows it and a trail grows behind.
//         1 game minute = 1 real second; after 15 s it fast-forwards (the rest takes ~5 s).
//         A walker can also press "Run" to switch to marathon pace.
// Step 3: the result, plus the time if our suggested (green) bins were there.
// Libraries: Leaflet (leafletjs.com). Walking routes: FOSSGIS OSRM server (routing.openstreetmap.de),
// free for light use with attribution. If it fails we fall back to a straight line × 1.3.

const game = {
  map: null,
  layers: null,          // everything drawn for one round, so it can be cleared
  bins: [],              // bins.json (today)
  suggested: [],         // bin_model.json → suggested (lat/lng)
  districts: [],
  businessDistricts: [],
  points: {},            // id → place
  frame: null,           // the running animation frame, so it can be stopped
};
const GAME_SPEED = { walk: 72, run: 311 };   // metres per minute (see about.html)
const CIRCUITY = 1.3;
const ROUTE_URL = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/";
const gameReduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Small helpers ----------

// Distance in metres between two { lat, lng } points (haversine formula)
function metresBetween(a, b) {
  const r = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

function nearestOf(start, list) {
  let best = null;
  let bestDistance = Infinity;
  list.forEach((item) => {
    const d = metresBetween(start, item);
    if (d < bestDistance) { best = item; bestDistance = d; }
  });
  return best;
}

// A random spot within 300 m of one of the business district's places
function randomStart(places) {
  const place = places[Math.floor(Math.random() * places.length)];
  const distance = 300 * Math.sqrt(Math.random());   // sqrt: spread evenly over the circle
  const angle = Math.random() * 2 * Math.PI;
  return {
    lat: place.lat + (distance * Math.sin(angle)) / 111320,
    lng: place.lng + (distance * Math.cos(angle)) / (111320 * Math.cos((place.lat * Math.PI) / 180)),
  };
}

function showMinutes(min) {
  if (min < 1) return "< 1 min";
  if (min >= 60) {
    const rest = Math.round(min % 60);
    return rest === 0 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 60)} h ${rest} min`;
  }
  return `${min.toFixed(1)} min`;
}

// A walking route along real streets: [{ lat, lng }, …] and its length in metres.
// The route server wants "lng,lat"; it answers with GeoJSON coordinates [lng, lat].
async function walkingRoute(from, to) {
  try {
    const url = `${ROUTE_URL}${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Route server answered ${response.status}`);
    const data = await response.json();
    const route = data.routes[0];
    const path = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    path.unshift(from);                                    // join the exact start and bin to the street
    path.push(to);
    return { path, metres: route.distance, straight: false };
  } catch (error) {
    console.warn("No walking route, using a straight line", error);
    return { path: [from, to], metres: metresBetween(from, to) * CIRCUITY, straight: true };
  }
}

// Where along the path are we after `metres`? Also says whether we are heading west (to flip the image).
function pointAlong(path, metres) {
  let left = metres;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const step = metresBetween(a, b);
    if (left <= step || i === path.length - 1) {
      const f = step > 0 ? Math.min(left / step, 1) : 1;
      return {
        point: { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f },
        index: i,
        west: b.lng < a.lng,
      };
    }
    left -= step;
  }
  return { point: path[path.length - 1], index: path.length - 1, west: false };
}

// ---------- The form ----------

// Landmarks drawn on the district map (round stickers in images/landmarks/) with a ribbon name tag.
// x, y, size are in the map's SVG units, placed by hand so stickers and ribbons don't pile up.
// fill: each district's watercolour colour.
// Spare pictures: zhongshan-2 (Xinzhongshan Linear Park), xinyi-2 (Taipei Dome), wanhua-2 (The Red House).
const LANDMARKS = {
  "北投區": { file: "beitou", label: "Beitou", name: "Beitou hot springs", x: 215, y: 200, size: 80, fill: "#E6DDB0" },
  "士林區": { file: "shilin", label: "Shilin", name: "Shilin Night Market", x: 410, y: 290, size: 80, fill: "#F0C6B2" },
  "內湖區": { file: "neihu", label: "Neihu", name: "Dahu Park bridge", x: 560, y: 560, size: 68, fill: "#F3E1A6" },
  "中山區": { file: "zhongshan", label: "Zhongshan", name: "The Grand Hotel", x: 290, y: 600, size: 54, fill: "#F4D2BA" },
  "松山區": { file: "songshan", label: "Songshan", name: "Raohe Night Market gate", x: 428, y: 598, size: 50, fill: "#EBD5B6" },
  "信義區": { file: "xinyi", label: "Xinyi", name: "Taipei 101", x: 445, y: 722, size: 56, fill: "#F2C9C4" },
  "南港區": { file: "nangang", label: "Nangang", name: "Taipei Music Center", x: 650, y: 728, size: 64, fill: "#F2D5A8" },
  "大同區": { file: "datong", label: "Datong", name: "Dihua Street", x: 212, y: 582, size: 48, fill: "#E9D7B9" },
  "中正區": { file: "zhongzheng", label: "Zhongzheng", name: "Chiang Kai-shek Memorial Hall", x: 250, y: 766, size: 56, fill: "#F1CDB4" },
  "萬華區": { file: "wanhua", label: "Wanhua", name: "Longshan Temple", x: 158, y: 800, size: 52, fill: "#EEC4AF" },
  "大安區": { file: "daan", label: "Da'an", name: "Daan Forest Park", x: 338, y: 800, size: 58, fill: "#D3E3BA" },
  "文山區": { file: "wenshan", label: "Wenshan", name: "Maokong Gondola", x: 400, y: 925, size: 70, fill: "#CFE0B4" },
};

// Storybook decorations: hills where Taipei meets the mountains, a few trees, clouds outside the city
const MAP_HILLS = [[300, 130, 1.3], [250, 160, 1], [470, 170, 1.2], [525, 215, 1], [620, 445, 1], [735, 800, 0.8], [510, 1000, 1.1], [560, 985, 0.9], [120, 330, 0.8]];
const MAP_TREES = [[160, 260], [330, 230], [360, 250], [600, 520], [520, 960], [445, 980], [700, 760], [560, 880]];
const MAP_CLOUDS = [[-60, 120, 1.2], [650, 110, 1], [700, 330, 0.8], [-80, 960, 1]];

const PICK_NS = "http://www.w3.org/2000/svg";
function pickEl(tag, attrs = {}) {
  const el = document.createElementNS(PICK_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

// Filters, the river mask and the sticker clips
function pickMapDefs() {
  return `
    <filter id="pick-wc" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4"/>
      <feDisplacementMap in="SourceGraphic" scale="4"/>
    </filter>
    <filter id="pick-paper">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="2"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.45  0 0 0 0 0.35  0 0 0 0.07 0"/>
    </filter>
    <filter id="pick-shadow"><feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#5A3E2B" flood-opacity="0.3"/></filter>
    <mask id="pick-river-mask">
      <rect x="-140" y="0" width="940" height="1057" fill="black"/>
      <path d="M-140,300 L70,300 L70,420 L240,430 L240,800 L330,800 L330,880 L-140,880 Z" fill="white"/>
    </mask>`;
}
function hillSVG([x, y, s]) {
  return `<g transform="translate(${x},${y}) scale(${s})"><path d="M-34,0 Q-20,-30 -4,-42 Q6,-48 14,-38 Q26,-22 36,0 Z" fill="#A9C58E"/>
    <path d="M-4,-42 Q6,-48 14,-38 Q26,-22 36,0 L6,0 Q10,-20 -4,-42 Z" fill="#8FB077"/></g>`;
}
function treeSVG([x, y]) {
  return `<g transform="translate(${x},${y}) scale(0.9)"><rect x="-1.5" y="0" width="3" height="8" fill="#8A6A4C"/>
    <circle cx="0" cy="-4" r="8" fill="#93B57C"/><circle cx="3" cy="-7" r="4" fill="#A8C792"/></g>`;
}
function cloudSVG([x, y, s]) {
  return `<g transform="translate(${x},${y}) scale(${s})" fill="#FFFFFF" opacity="0.85"><ellipse rx="34" ry="12"/>
    <ellipse cx="-12" cy="-8" rx="14" ry="12"/><ellipse cx="10" cy="-11" rx="17" ry="15"/></g>`;
}
// A name ribbon with folded tails, centred on (0, 0) at its top edge
function ribbonSVG(text, big) {
  const w = text.length * (big ? 8.2 : 7.4) + 18;
  const h = big ? 20 : 18;
  return `<path d="M${-w / 2 - 9},4 h12 v${h} h-12 l5,${-h / 2} z" fill="#C9A47F"/>
    <path d="M${w / 2 + 9},4 h-12 v${h} h12 l-5,${-h / 2} z" fill="#C9A47F"/>
    <rect x="${-w / 2}" y="0" width="${w}" height="${h}" rx="2" fill="#FBF3E2" stroke="#9C7553" stroke-width="1.2"/>
    <text x="0" y="${h / 2 + 0.5}" text-anchor="middle" dominant-baseline="middle" font-size="${big ? 13 : 12}" font-weight="700" fill="#5A3E2B">${text}</text>`;
}

// Step 1: the Taipei map, drawn like a storybook. Each district is a button with its landmark sticker.
async function setupPickMap() {
  const box = document.querySelector("#game-pick-map");
  box.innerHTML = await loadText("data/taipei-districts.svg");
  const svg = box.querySelector("svg");
  const paths = [...svg.querySelectorAll("path[data-district]")];
  const firstPath = paths[0];
  const allD = paths.map((p) => p.getAttribute("d"));

  // Background layers, all under the districts: paper, clouds, the river along the west edge
  const defs = pickEl("defs");
  defs.innerHTML = pickMapDefs();
  const back = pickEl("g", { class: "pick-back", "aria-hidden": "true" });
  back.innerHTML = `
    <rect x="-140" y="0" width="940" height="1057" fill="#F7EEDC"/>
    <rect x="-140" y="0" width="940" height="1057" filter="url(#pick-paper)"/>
    ${MAP_CLOUDS.map(cloudSVG).join("")}
    <g mask="url(#pick-river-mask)" filter="url(#pick-wc)">
      ${allD.map((d) => `<path d="${d}" fill="#9CC3D3" stroke="#9CC3D3" stroke-width="26" stroke-linejoin="round"/>`).join("")}
    </g>
    <g mask="url(#pick-river-mask)">
      ${allD.map((d) => `<path d="${d}" fill="none" stroke="#C4DDE6" stroke-width="6" stroke-dasharray="14 10" transform="translate(-9,2)"/>`).join("")}
    </g>`;
  svg.insertBefore(back, firstPath);
  svg.insertBefore(defs, back);

  // Layers above the districts: dashed borders, hills and trees, the red outlines, then stickers
  const front = pickEl("g", { class: "pick-front", "aria-hidden": "true" });
  front.innerHTML = `
    <g class="pick-borders">${allD.map((d) => `<path d="${d}"/>`).join("")}</g>
    ${MAP_HILLS.map(hillSVG).join("")}${MAP_TREES.map(treeSVG).join("")}`;
  const outlines = pickEl("g", { class: "pick-outline", "aria-hidden": "true" });
  game.hoverOutline = pickEl("path", { class: "is-hover-outline" });
  game.pickedOutline = pickEl("path");
  outlines.append(game.hoverOutline, game.pickedOutline);
  const stickers = pickEl("g", { class: "pick-stickers", "aria-hidden": "true" });
  svg.append(front, outlines, stickers);

  game.districts.forEach((district) => {
    const path = svg.querySelector(`path[data-district="${district.district}"]`);
    if (!path) return;
    const landmark = LANDMARKS[district.district];
    path.setAttribute("tabindex", "0");
    path.setAttribute("role", "button");
    path.setAttribute("aria-label", `${landmark ? landmark.label : district.district_en} District${landmark ? `, ${landmark.name}` : ""}`);
    if (landmark) path.style.setProperty("--district-fill", landmark.fill);
    const choose = () => {
      pickDistrict(district.district);
      if (isPhoneSetup()) setTimeout(() => showSetupScreen("area"), gameReduceMotion ? 0 : 350);   // phones: step 2 gets its own screen
    };
    path.addEventListener("click", choose);
    path.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        choose();
      }
    });

    if (landmark) {
      const { x, y, size } = landmark;
      const sticker = pickEl("g", { class: "landmark" });
      sticker.dataset.district = district.district;
      sticker.innerHTML = `
        <clipPath id="clip-${landmark.file}"><circle cx="${x}" cy="${y}" r="${size / 2 - 3}"/></clipPath>
        <circle class="landmark-frame" cx="${x}" cy="${y}" r="${size / 2}" fill="#FBF3E2" stroke="#9C7553" stroke-width="1.4" filter="url(#pick-shadow)"/>
        <image href="images/landmarks/${landmark.file}.webp" x="${x - size / 2 + 2}" y="${y - size / 2 + 2}"
          width="${size - 4}" height="${size - 4}" clip-path="url(#clip-${landmark.file})"/>
        <g transform="translate(${x},${y + size / 2 - 4})">${ribbonSVG(landmark.label, size >= 64)}</g>`;
      // No picture: keep the ribbon (it is the district's name), drop the empty frame
      sticker.querySelector("image").addEventListener("error", (event) => {
        event.target.remove();
        sticker.querySelector(".landmark-frame").remove();
      });
      stickers.appendChild(sticker);
    }
    // Hover or focus: a thin red outline, and the sticker grows a little
    const hover = (on) => {
      game.hoverOutline.setAttribute("d", on ? path.getAttribute("d") : "");
      const sticker = stickers.querySelector(`.landmark[data-district="${district.district}"]`);
      if (sticker) sticker.classList.toggle("is-hovered", on);
    };
    path.addEventListener("mouseenter", () => hover(true));
    path.addEventListener("mouseleave", () => hover(false));
    path.addEventListener("focus", () => hover(true));
    path.addEventListener("blur", () => hover(false));
  });
}

// The setup is one block that shows one screen at a time:
// wide screens: "place" (map + business districts side by side) → "character"
// phones:       "place" (map) → "area" (business districts) → "character"
const phoneSetup = window.matchMedia("(max-width: 800px)");
function isPhoneSetup() { return phoneSetup.matches; }

function showSetupScreen(name, { focus = true } = {}) {
  const form = document.querySelector("#game-form");
  if (name === "area" && !isPhoneSetup()) name = "place";       // wide screens show steps 1 and 2 together
  form.dataset.screen = name;
  if (name === "character") {
    const bd = game.businessDistricts.find((b) => b.name === new FormData(form).get("area"));
    const landmark = LANDMARKS[game.picked];
    document.querySelector("#game-summary").textContent = `${landmark ? landmark.label : ""}${bd ? ` · ${bd.name_en}` : ""}`;
  }
  // Keep the top of the block in view, and move keyboard focus to the new step
  if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ behavior: gameReduceMotion ? "auto" : "smooth" });
  if (focus) {
    const step = { place: "#game-place-step", area: "#game-area-step", character: "#game-character-step" }[name];
    document.querySelector(step).focus({ preventScroll: true });
  }
}

// Step 2: after a district is chosen, list its business districts as choices
function pickDistrict(districtId) {
  const district = game.districts.find((d) => d.district === districtId);
  game.picked = districtId;
  document.querySelectorAll("#game-pick-map path[data-district], #game-pick-map .landmark").forEach((p) => {
    p.classList.toggle("is-picked", p.dataset.district === districtId);
  });
  const pickedPath = document.querySelector(`#game-pick-map path[data-district="${districtId}"]`);
  if (pickedPath && game.pickedOutline) game.pickedOutline.setAttribute("d", pickedPath.getAttribute("d"));
  // Keep the picked sticker on top of its neighbours
  const sticker = document.querySelector(`#game-pick-map .landmark[data-district="${districtId}"]`);
  if (sticker) sticker.parentNode.appendChild(sticker);
  // Use the map's own spelling (e.g. "Da'an")
  const landmark = LANDMARKS[districtId];
  document.querySelector("#game-picked").textContent = landmark ? landmark.label : district.district_en;

  const areas = game.businessDistricts
    .filter((bd) => bd.district === districtId && bd.point_ids.length > 0)
    .sort((a, b) => b.walk_now - a.walk_now);          // the far ones first: more fun
  document.querySelector("#game-areas").innerHTML = areas.map((bd, i) => `
    <label class="area-option">
      <input type="radio" name="area" value="${bd.name}"${i === 0 ? " checked" : ""}>
      <span>${bd.name_en}</span>
    </label>`).join("");
  document.querySelector("#game-picked-in").hidden = false;
  document.querySelector("#game-area-empty").hidden = true;
  document.querySelector("#game-start").disabled = areas.length === 0;
  document.querySelector("#game-next").disabled = areas.length === 0;
}

// If the reader opened a district in the Explore map, start the game there
function preselectFromExplore() {
  if (typeof explore !== "undefined" && explore.current) {
    pickDistrict(explore.current.district);
    showSetupScreen(isPhoneSetup() ? "area" : "place", { focus: false });
  }
}

// ---------- The map ----------

function setupMap() {
  game.map = L.map("game-map", { scrollWheelZoom: false, zoomControl: false }).setView([25.05, 121.53], 12);
  L.control.zoom({ position: "bottomright" }).addTo(game.map);   // keep the top corners for the timer
  // Esri World Street Map: main roads and places are labelled in English as well as Chinese
  // (OpenStreetMap tiles show Chinese only; switch back to them for a Chinese version)
  const tiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: 'Tiles &copy; Esri · Routes: <a href="https://routing.openstreetmap.de/">FOSSGIS OSRM</a>, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(game.map);

  // Spec E3: if the street map can't load, say so; the game still works on a plain background
  tiles.on("tileerror", () => {
    document.querySelector("#game-map").classList.add("tiles-failed");
  });
  game.layers = L.layerGroup().addTo(game.map);
}

// The character on the map: the raccoon waddles, the runner bounces (CSS animations)
function characterIcon(speed, facingLeft) {
  const isRunner = speed === "run";
  const src = isRunner ? "images/runner.webp" : "images/raccoon.webp";
  const size = isRunner ? [52, 100] : [70, 86];
  return L.divIcon({
    className: `character-marker ${isRunner ? "is-runner" : "is-raccoon"}${facingLeft ? " is-left" : ""}`,
    html: `<img src="${src}" alt="">`,
    iconSize: size,
    iconAnchor: [size[0] / 2, size[1] - 4],   // feet on the spot
  });
}

// ---------- One round ----------

async function play(event) {
  event.preventDefault();
  cancelAnimationFrame(game.frame);
  game.layers.clearLayers();

  const chosen = new FormData(document.querySelector("#game-form")).get("area");
  const bd = game.businessDistricts.find((b) => b.name === chosen);
  const startSpeed = new FormData(document.querySelector("#game-form")).get("speed");
  const places = bd.point_ids.map((id) => game.points[id]);

  // Step 1 → step 2: hide the choices, show the map
  document.querySelector("#game-form").hidden = true;
  document.querySelector("#game-play").hidden = false;
  document.querySelector("#game-result").hidden = true;
  document.querySelector("#hud-place").textContent = bd.name_en;
  document.querySelector("#game-minutes").textContent = "0.0";
  document.querySelector("#game-boost").hidden = true;
  game.map.invalidateSize();                          // the map box was hidden; let Leaflet measure it again
  document.querySelector("#game-play").scrollIntoView({ behavior: gameReduceMotion ? "auto" : "smooth", block: "center" });

  const start = randomStart(places);
  game.map.setView([start.lat, start.lng], 17, { animate: false });
  showCountdownText("Finding the way…");

  // Two walking routes: to today's nearest bin, and to the nearest bin if our suggested ones existed
  const [today, withNew] = await Promise.all([
    walkingRoute(start, nearestOf(start, game.bins)),
    walkingRoute(start, nearestOf(start, game.bins.concat(game.suggested))),
  ]);
  const target = today.path[today.path.length - 1];

  // Bins around the route: red = today, green = suggested
  const radius = Math.max(today.metres, 600);
  const dot = (p, color) => L.circleMarker([p.lat, p.lng], { radius: 6, color: "#FFFFFF", weight: 2, fillColor: color, fillOpacity: 1 });
  game.bins.filter((b) => metresBetween(start, b) < radius).forEach((b) => dot(b, "#C4000F").addTo(game.layers));
  game.suggested.filter((s) => metresBetween(start, s) < radius).forEach((s) => dot(s, "#2E7A1F").addTo(game.layers));
  dot(target, "#C4000F").setRadius(9).addTo(game.layers);      // the bin we are heading to is bigger

  // The route: dashed ahead, a solid trail grows behind the character
  const latlngs = today.path.map((p) => [p.lat, p.lng]);
  L.polyline(latlngs, { color: "#1A1210", weight: 3, dashArray: "6 8", opacity: 0.55 }).addTo(game.layers);
  const trail = L.polyline([latlngs[0]], { color: "#C4000F", weight: 6, opacity: 0.85 }).addTo(game.layers);
  const character = L.marker([start.lat, start.lng], { icon: characterIcon(startSpeed, false), keyboard: false }).addTo(game.layers);

  const round = { bd, start, today, withNew, startSpeed, trail, character, latlngs };
  document.querySelector("#game-status").textContent =
    `Started near ${bd.name_en}. ${startSpeed === "run" ? "Running" : "Walking"} to the nearest street bin.`;

  if (gameReduceMotion) {
    hideCountdown();
    trail.setLatLngs(latlngs);
    character.setLatLng(latlngs[latlngs.length - 1]);
    finish(round, today.metres / GAME_SPEED[startSpeed], 0);
    return;
  }
  countdown(() => move(round));
}

function showCountdownText(text) {
  const box = document.querySelector("#game-countdown");
  box.textContent = text;
  box.classList.add("is-small");
  box.hidden = false;
}

function hideCountdown() {
  document.querySelector("#game-countdown").hidden = true;
}

// "3, 2, 1, Go!" over the map
function countdown(done) {
  const box = document.querySelector("#game-countdown");
  const words = ["3", "2", "1", "Go!"];
  box.classList.remove("is-small");
  box.hidden = false;
  words.forEach((word, i) => {
    setTimeout(() => {
      box.textContent = word;
      box.classList.remove("pop");
      void box.offsetWidth;              // restart the CSS pop animation
      box.classList.add("pop");
    }, i * 700);
  });
  setTimeout(() => { hideCountdown(); done(); }, words.length * 700);
}

// Move along the route. 1 real second = 1 game minute for the first 15 seconds; after that the
// clock fast-forwards so the rest takes about 5 seconds (the timer still shows real minutes).
// A walker can also switch to marathon pace at any time: 311 m a minute instead of 72 (4.3 × faster).
const NORMAL_SECONDS = 15;
const FAST_FORWARD_SECONDS = 5;

function move(round) {
  const boost = document.querySelector("#game-boost");
  const fastForward = document.querySelector("#game-fastforward");
  const minutesText = document.querySelector("#game-minutes");
  let speed = round.startSpeed;
  let metres = 0;
  let walkMinutes = 0;
  let runMinutes = 0;
  let realSeconds = 0;
  let timeScale = 1;                 // game minutes per real second
  let last = performance.now();
  let facingWest = false;

  // How fast the clock must run so the rest of the trip takes about 5 real seconds
  function updateTimeScale() {
    if (realSeconds < NORMAL_SECONDS) { timeScale = 1; return; }
    const minutesLeft = (round.today.metres - metres) / GAME_SPEED[speed];
    timeScale = Math.max(1, minutesLeft / FAST_FORWARD_SECONDS);
    fastForward.textContent = `Fast-forward ×${timeScale.toFixed(1)}`;
    fastForward.hidden = timeScale <= 1;
  }

  fastForward.hidden = true;
  boost.hidden = speed === "run";
  boost.onclick = () => {
    speed = "run";
    boost.hidden = true;
    round.character.setIcon(characterIcon("run", facingWest));
    document.querySelector(".game-stage").classList.add("is-boosted");
    setTimeout(() => document.querySelector(".game-stage").classList.remove("is-boosted"), 600);
    document.querySelector("#game-status").textContent = "Switched to marathon pace.";
    if (realSeconds >= NORMAL_SECONDS) updateTimeScale();   // keep the fast-forward fair for the new pace
  };

  function frame(now) {
    const seconds = Math.min((now - last) / 1000, 0.1);   // a long pause (hidden tab) doesn't jump ahead
    last = now;
    const wasNormal = realSeconds < NORMAL_SECONDS;
    realSeconds += seconds;
    if (wasNormal && realSeconds >= NORMAL_SECONDS) updateTimeScale();   // 15 s reached: fast-forward

    const gameMinutes = seconds * timeScale;
    metres = Math.min(metres + GAME_SPEED[speed] * gameMinutes, round.today.metres);
    if (speed === "walk") { walkMinutes += gameMinutes; } else { runMinutes += gameMinutes; }

    // The route's drawn length can differ a little from its official length: scale to fit
    const at = pointAlong(round.today.path, (metres / round.today.metres) * pathLength(round.today.path));
    round.character.setLatLng([at.point.lat, at.point.lng]);
    round.trail.setLatLngs(round.latlngs.slice(0, at.index).concat([[at.point.lat, at.point.lng]]));
    if (at.west !== facingWest) {                         // turn the character around
      facingWest = at.west;
      const el = round.character.getElement();
      if (el) el.classList.toggle("is-left", facingWest);
    }
    game.map.panTo([at.point.lat, at.point.lng], { animate: false });   // the camera follows
    minutesText.textContent = (walkMinutes + runMinutes).toFixed(1);

    if (metres < round.today.metres) {
      game.frame = requestAnimationFrame(frame);
    } else {
      boost.hidden = true;
      fastForward.hidden = true;
      finish(round, walkMinutes, runMinutes);
    }
  }
  game.frame = requestAnimationFrame(frame);
}

function pathLength(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += metresBetween(path[i - 1], path[i]);
  return total;
}

// The same trip to the nearest bin if our suggested bins existed, with the same choices:
// walk for as long as the reader walked, then run (if they switched) — or walk all the way.
function sameChoicesMinutes(metres, startSpeed, walkMinutes, ran) {
  if (startSpeed === "run") return metres / GAME_SPEED.run;
  if (!ran) return metres / GAME_SPEED.walk;
  const walked = walkMinutes * GAME_SPEED.walk;            // metres covered before switching
  if (metres <= walked) return metres / GAME_SPEED.walk;   // would have arrived before switching
  return walkMinutes + (metres - walked) / GAME_SPEED.run;
}

function finish(round, walkMinutes, runMinutes) {
  const { bd, today, withNew } = round;
  const ran = runMinutes > 0;
  const total = walkMinutes + runMinutes;
  const minutesNew = sameChoicesMinutes(withNew.metres, round.startSpeed, walkMinutes, ran);

  // The route to the nearest bin if our suggested ones were there: green, dotted
  L.polyline(withNew.path.map((p) => [p.lat, p.lng]), { color: "#2E7A1F", weight: 5, dashArray: "2 8" }).addTo(game.layers);

  // Zoom out to show the whole trip, then lay the result over the map
  const all = today.path.concat(withNew.path).map((p) => [p.lat, p.lng]);
  game.map.flyToBounds(L.latLngBounds(all).pad(0.2), { duration: gameReduceMotion ? 0 : 1 });

  // How the time was spent: walking, running, or both (each with its own time)
  const how = round.startSpeed === "run" ? "Running"
    : (ran ? `Walking ${showMinutes(walkMinutes)} + Running ${showMinutes(runMinutes)}` : "Walking");
  document.querySelector("#result-now").textContent = showMinutes(total);
  document.querySelector("#result-now-note").textContent = how;
  document.querySelector("#result-after").textContent = showMinutes(minutesNew);

  // Three endings:
  // - over 5 minutes: report it
  // - within 5 minutes only because of running (walking all the way would take over 5): report it too
  // - within 5 minutes walking: try somewhere else
  const walkOnlyMinutes = today.metres / GAME_SPEED.walk;
  const onlyByRunning = total <= 5 && (ran || round.startSpeed === "run") && walkOnlyMinutes > 5;
  const tooFar = total > 5 || onlyByRunning;
  document.querySelector("#result-title").textContent =
    total > 5 ? "Tiresome? Report it to the Taipei City Government."
    : onlyByRunning ? "Don't want to run to a trash bin? Report it to the Taipei City Government."
    : "Not bad! Try other places.";
  document.querySelector("#result-report").hidden = !tooFar;

  // Two bars, one above the other, both measured against the longer time (no scale needed)
  const longest = Math.max(total, minutesNew, 0.1);
  const nowBar = document.querySelector("#result-now-bar");
  const afterBar = document.querySelector("#result-after-bar");
  nowBar.style.width = "0%";
  afterBar.style.width = "0%";

  setTimeout(() => {
    document.querySelector("#game-result").hidden = false;
    // Grow the bars after the card shows (CSS transition)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      nowBar.style.width = `${Math.max(2, (total / longest) * 100)}%`;
      afterBar.style.width = `${Math.max(2, (minutesNew / longest) * 100)}%`;
    }));
    document.querySelector(".result-card").focus({ preventScroll: true });   // screen readers read the result; Tab reaches the buttons
  }, gameReduceMotion ? 0 : 1100);
  document.querySelector("#game-status").textContent =
    `Reached a street bin in ${showMinutes(total)}. With our suggested bins: ${showMinutes(minutesNew)}.`;

  document.querySelector("#game").dataset.place = bd.name_en;   // report.js uses this
}

// ---------- Start ----------

async function initGame() {
  try {
    const [bins, model, districts, businessDistricts, points] = await Promise.all([
      loadJSON("data/bins.json"),
      loadJSON("data/bin_model.json"),
      loadJSON("data/districts.json"),
      loadJSON("data/business_districts.json"),
      loadJSON("data/points.json"),
    ]);
    game.bins = bins;
    game.suggested = model.suggested.map((s) => ({ lat: s.lat, lng: s.lng }));
    game.districts = districts;
    game.businessDistricts = businessDistricts;
    points.forEach((p) => { game.points[p.id] = p; });

    await setupPickMap();
    setupMap();
    document.querySelector("#game-form").addEventListener("submit", play);
    // Video-game style "selected!" blink when a business district or a character is chosen
    document.querySelector("#game-form").addEventListener("change", (event) => {
      const option = event.target.closest(".area-option, .character-card");
      if (!option || gameReduceMotion) return;
      option.classList.remove("is-flashing");
      void option.offsetWidth;                       // restart the animation if chosen again
      option.classList.add("is-flashing");
    });
    // Choosing a business district with a tap or click goes on to step 3 (after the quick blink).
    // Arrow keys also select radios, so for keyboards the Next button does it instead.
    let pointerAt = 0;
    document.querySelector("#game-areas").addEventListener("pointerdown", () => { pointerAt = Date.now(); });
    document.querySelector("#game-areas").addEventListener("click", (event) => {
      if (!event.target.closest(".area-option") || Date.now() - pointerAt > 1000) return;
      const option = event.target.closest(".area-option");
      if (!gameReduceMotion) {
        option.classList.remove("is-flashing");
        void option.offsetWidth;
        option.classList.add("is-flashing");
      }
      setTimeout(() => showSetupScreen("character"), gameReduceMotion ? 0 : 400);
    });
    // Next / Back buttons
    document.querySelectorAll("#game-form [data-go]").forEach((button) => {
      button.addEventListener("click", () => showSetupScreen(button.dataset.go));
    });
    document.querySelector("#game-form").addEventListener("animationend", (event) => {
      event.target.closest(".area-option, .character-card")?.classList.remove("is-flashing");
    });
    // Play again: back to step 1, with the last choices still selected
    document.querySelector("#play-again").addEventListener("click", () => {
      cancelAnimationFrame(game.frame);
      document.querySelector("#game-play").hidden = true;
      document.querySelector("#game-form").hidden = false;
      showSetupScreen(isPhoneSetup() ? "area" : "place", { focus: false });
      document.querySelector("#game").scrollIntoView({ behavior: gameReduceMotion ? "auto" : "smooth" });
      const picked = document.querySelector("#game-pick-map path.is-picked");
      if (picked) picked.focus({ preventScroll: true });
    });

    // Coming from the Explore map: the district is already chosen
    document.querySelectorAll('a[href="#game"]').forEach((link) => link.addEventListener("click", preselectFromExplore));
  } catch (error) {
    console.error(error);
    document.querySelector("#game-map").innerHTML = '<p class="map-status">Couldn\'t load the game. Please refresh.</p>';
  }
}

initGame();