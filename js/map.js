// map.js — Explore section: Taipei map (12 districts) → one district (zoom) → business districts.
// Data: districts.json, business_districts.json, bins.json, bins_change.json, bin_model.json
// (all numbers are worked out in Python; this file only draws and shows them).
// Uses loadJSON / loadText from data.js. Names start with "explore" or "map" so they don't
// clash with landing.js (classic <script> files share one global scope).

const mapSvgNS = "http://www.w3.org/2000/svg";
const mapReduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const BAR_MAX_MIN = 15;   // bars stop at 15 min, longer walks get a "≫" mark

const explore = {
  svg: null,
  fullViewBox: null,     // { x, y, w, h } of the whole city
  districts: [],
  businessDistricts: [],
  change: {},            // "中山區" → { y2020, y2026 }
  current: null,         // the district being shown, or null for Taipei
  zooming: false,        // ignore clicks while the zoom runs (spec E15)
};

// ---------- Small helpers ----------

// 56.4 → "56.4 min"; 101.7 → "1 h 42 min"; 0.3 → "< 1 min"
function formatMinutes(min) {
  if (min < 1) return "< 1 min";
  if (min >= 60) {
    const rest = Math.round(min % 60);
    return rest === 0 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 60)} h ${rest} min`;
  }
  return `${min.toFixed(1)} min`;
}

// The rounded number on screen decides, so a label never disagrees with the text
function isOverFive(min) {
  return Number(min.toFixed(1)) > 5;
}

function districtName(district) {
  return `${district.district_en} District`;
}

// ---------- Map drawing ----------

function makeCircle(x, y, className) {
  const circle = document.createElementNS(mapSvgNS, "circle");
  circle.setAttribute("cx", x);
  circle.setAttribute("cy", y);
  if (className) circle.setAttribute("class", className);
  return circle;
}

// lat/lng → SVG x/y, with the numbers stored on the SVG (same projection as the Python build)
function project(svg, lat, lng) {
  const d = svg.dataset;
  return {
    x: (lng - Number(d.minLng)) * Number(d.k) * Number(d.scale),
    y: (Number(d.maxLat) - lat) * Number(d.scale),
  };
}

function drawBins(svg, bins) {
  const group = document.createElementNS(mapSvgNS, "g");
  group.setAttribute("class", "explore-bins");
  bins.forEach((bin) => {
    const { x, y } = project(svg, bin.lat, bin.lng);
    group.appendChild(makeCircle(x.toFixed(1), y.toFixed(1)));
  });
  svg.appendChild(group);
}

// Suggested new bins (green). Each one belongs to one business district and its district.
// The "ping" ring sits under the dot and is only animated inside the chosen district.
function drawSuggested(svg, spots) {
  const pings = document.createElementNS(mapSvgNS, "g");
  pings.setAttribute("class", "explore-pings");
  const dots = document.createElementNS(mapSvgNS, "g");
  dots.setAttribute("class", "explore-suggested");

  spots.forEach((spot) => {
    const [x, y] = spot.xy;
    const ping = makeCircle(x, y, "ping");
    ping.dataset.district = spot.district;
    ping.style.animationDelay = `${(Math.random() * 5).toFixed(2)}s`;   // rings don't pulse in step
    pings.appendChild(ping);

    const dot = makeCircle(x, y);
    dot.dataset.district = spot.district;
    dots.appendChild(dot);
  });
  svg.appendChild(pings);
  svg.appendChild(dots);
}

// Dot size follows the map's width on screen (RWD), then is converted to SVG units,
// so zooming into a district doesn't blow the dots up.
function resizeDots(viewBoxWidth) {
  const screenWidth = explore.svg.getBoundingClientRect().width || 1;
  const unit = viewBoxWidth / screenWidth;                       // SVG units per screen pixel
  const dotPx = Math.min(3, Math.max(1.5, screenWidth / 220));   // 1.5–3 px
  explore.svg.querySelectorAll(".explore-bins circle, .explore-suggested circle, .ping")
    .forEach((c) => c.setAttribute("r", dotPx * unit));
  // numbered business-district markers keep the same size on screen
  explore.svg.querySelectorAll(".bd-marker").forEach((m) => {
    m.setAttribute("transform", `translate(${m.dataset.x} ${m.dataset.y}) scale(${unit})`);
  });
}

function setViewBox(box) {
  explore.svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
}

// Zoom by animating four numbers, then writing them into the viewBox on every frame
function zoomTo(target, done) {
  const box = explore.svg.viewBox.baseVal;
  const from = { x: box.x, y: box.y, w: box.width, h: box.height };

  if (mapReduceMotion) {
    setViewBox(target);
    resizeDots(target.w);
    done();
    return;
  }

  explore.zooming = true;
  anime.animate(from, {
    x: target.x,
    y: target.y,
    w: target.w,
    h: target.h,
    duration: 800,
    ease: "inOutQuad",
    onUpdate: () => {
      setViewBox(from);
      resizeDots(from.w);
    },
    onComplete: () => {
      explore.zooming = false;
      done();
    },
  });
}

// The district's box with some space around it, keeping the map's shape
function districtBox(path) {
  const b = path.getBBox();
  const full = explore.fullViewBox;
  const ratio = full.w / full.h;
  let w = b.width * 1.3;
  let h = b.height * 1.3;
  if (w / h > ratio) { h = w / ratio; } else { w = h * ratio; }
  return { x: b.x + b.width / 2 - w / 2, y: b.y + b.height / 2 - h / 2, w, h };
}

// Fade everything outside the chosen district (null = show everything again)
function highlightDistrict(district) {
  const path = district
    ? explore.svg.querySelector(`path[data-district="${district.district}"]`)
    : null;

  explore.svg.querySelectorAll(".explore-bins circle").forEach((c) => {
    // isPointInFill asks the browser whether the dot sits inside the district's shape
    const point = new DOMPoint(Number(c.getAttribute("cx")), Number(c.getAttribute("cy")));
    c.classList.toggle("is-dim", Boolean(path) && !path.isPointInFill(point));
  });
  explore.svg.querySelectorAll(".explore-suggested circle").forEach((c) => {
    c.classList.toggle("is-dim", Boolean(district) && c.dataset.district !== district.district);
  });
  explore.svg.querySelectorAll(".ping").forEach((c) => {
    c.classList.toggle("is-on", Boolean(district) && c.dataset.district === district.district);
  });
}

// Numbered markers for the business districts (same numbers as the list).
// Business districts that share the same places (e.g. five around one MRT station) get ONE marker: "2–6".
function drawMarkers(rows) {
  removeMarkers();
  const group = document.createElementNS(mapSvgNS, "g");
  group.setAttribute("class", "bd-markers");

  // Group business districts whose markers would overlap (closer than 8 SVG units ≈ 60 m)
  const spots = [];
  rows.forEach((bd) => {
    const [x, y] = bd.marker_xy;
    const near = spots.find((list) => Math.hypot(list[0].marker_xy[0] - x, list[0].marker_xy[1] - y) < 8);
    if (near) { near.push(bd); } else { spots.push([bd]); }
  });

  spots.forEach((list) => {
    const numbers = list.map((bd) => bd.number);
    numbers.sort((a, b) => a - b);
    const isRange = numbers.length > 2 && numbers[numbers.length - 1] - numbers[0] === numbers.length - 1;
    const label = isRange ? `${numbers[0]}–${numbers[numbers.length - 1]}` : numbers.join(",");
    const width = Math.max(20, label.length * 7 + 8);   // a pill grows with its label

    const marker = document.createElementNS(mapSvgNS, "g");
    marker.setAttribute("class", list.some((bd) => bd.needsBins) ? "bd-marker" : "bd-marker is-ok");
    marker.dataset.x = list[0].marker_xy[0];
    marker.dataset.y = list[0].marker_xy[1];
    marker.innerHTML = `<rect x="${-width / 2}" y="-10" width="${width}" height="20" rx="10"></rect><text dy="0.35em">${label}</text>`;
    group.appendChild(marker);
  });
  // put markers under the bins and green dots, so a new set in the middle of an area stays visible
  explore.svg.insertBefore(group, explore.svg.querySelector(".explore-bins"));
}

function removeMarkers() {
  const old = explore.svg.querySelector(".bd-markers");
  if (old) old.remove();
}

// Put the card in the map corner that covers the fewest of this district's dots
function placeCard() {
  const card = document.querySelector("#district-card");
  const stage = document.querySelector(".map-stage").getBoundingClientRect();
  const cardBox = card.getBoundingClientRect();
  const gap = 8;
  const backButton = document.querySelector("#back-button").getBoundingClientRect();
  const topOffset = backButton.bottom - stage.top + gap;   // stay below the back button

  const corners = {
    "top-left": { left: 0, top: topOffset },
    "top-right": { left: stage.width - cardBox.width, top: 0 },
    "bottom-left": { left: 0, top: stage.height - cardBox.height },
    "bottom-right": { left: stage.width - cardBox.width, top: stage.height - cardBox.height },
  };

  // Screen positions of what matters: this district's bins, its green dots and its markers
  const important = [
    ...explore.svg.querySelectorAll(".explore-bins circle:not(.is-dim)"),
    ...explore.svg.querySelectorAll(".explore-suggested circle:not(.is-dim)"),
    ...explore.svg.querySelectorAll(".bd-marker"),
  ].map((el) => el.getBoundingClientRect());

  let best = null;
  Object.values(corners).forEach((corner) => {
    const left = stage.left + corner.left;
    const top = stage.top + corner.top;
    const covered = important.filter((r) =>
      r.right > left && r.left < left + cardBox.width && r.bottom > top && r.top < top + cardBox.height
    ).length;
    if (!best || covered < best.covered) best = { ...corner, covered };
  });

  card.style.left = `${best.left}px`;
  card.style.top = `${best.top}px`;
}

// ---------- Taipei layer ----------

function hintFor(district) {
  return `${districtName(district)}: ${district.street_bins} street bins today · suggested ${district.add} more`;
}

function setupDistrictPaths() {
  const hint = document.querySelector(".map-hint");
  const defaultHint = hint.textContent;

  explore.districts.forEach((district) => {
    const path = explore.svg.querySelector(`path[data-district="${district.district}"]`);
    if (!path) return;

    // Each district works like a button for keyboard and screen reader users
    path.setAttribute("tabindex", "0");
    path.setAttribute("role", "button");
    path.setAttribute("aria-label", hintFor(district) + ". Show details.");

    const showHint = () => { if (!explore.current) hint.textContent = hintFor(district); };
    const hideHint = () => { if (!explore.current) hint.textContent = defaultHint; };
    path.addEventListener("mouseenter", showHint);
    path.addEventListener("focus", showHint);
    path.addEventListener("mouseleave", hideHint);
    path.addEventListener("blur", hideHint);

    path.addEventListener("click", () => openDistrict(district));
    path.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openDistrict(district);
      }
    });
  });
}

// Phones: a small menu does the same job as tapping the map
function fillDistrictSelect() {
  const select = document.querySelector("#district-select");
  explore.districts.forEach((district) => {
    const option = document.createElement("option");
    option.value = district.district;
    option.textContent = district.district_en;
    select.appendChild(option);
  });
  select.addEventListener("change", () => {
    const district = explore.districts.find((d) => d.district === select.value);
    if (district) openDistrict(district);
  });
}

// Guide new readers: one district at a time glows very slowly, until the reader opens one
const tapHint = { timer: null, index: 0 };

function startTapHint() {
  const paths = [...explore.svg.querySelectorAll("path[data-district]")];
  if (mapReduceMotion || paths.length === 0) return;   // the "Tap a district" label stays; no glowing

  function next() {
    paths.forEach((p) => p.classList.remove("is-hinted"));
    paths[tapHint.index % paths.length].classList.add("is-hinted");
    tapHint.index += 1;
  }
  next();
  tapHint.timer = setInterval(next, 4000);   // a new district every 4 s (the glow itself takes 2 s in CSS)
}

function stopTapHint() {
  clearInterval(tapHint.timer);
  explore.svg.querySelectorAll(".is-hinted").forEach((p) => p.classList.remove("is-hinted"));
  document.querySelector("#map-tap-tip").hidden = true;
}

// ---------- District layer ----------

function fillCard(district, rowCount) {
  const c = explore.change[district.district];
  document.querySelector("#card-2020").textContent = c.y2020;
  document.querySelector("#card-2026").textContent = c.y2026;
  document.querySelector("#card-bds").textContent =
    `${rowCount} business district${rowCount === 1 ? "" : "s"}`;
}

function fillKey(district) {
  const none = district.add === 0;
  const helped = none && isOverFive(district.walk_now_max);   // nothing added here, but sets next door help
  document.querySelector(".district-key-add").innerHTML = none
    ? (helped ? "New bins next door are enough here" : "No new bins needed here")
    : `Add about <span class="key-number">${district.add}</span> bin set${district.add === 1 ? "" : "s"}`;
  document.querySelector("#walk-after").parentElement.hidden = none && !helped;
  const chips = [];
  if (district.add_close) chips.push(`<span class="chip">${ICON_WALK}<strong>${district.add_close}</strong> to be closer</span>`);
  if (district.add_big) chips.push(`<span class="chip">${ICON_CUP}<strong>${district.add_big}</strong> to hold the crowds</span>`);
  document.querySelector("#key-chips").innerHTML = chips.join("");
  // "9 in 10 spots": the walk that 9 in 10 spots in a business district stay within
  document.querySelector("#walk-now").textContent =
    `${formatMinutes(district.walk_now_max)} (${district.worst_bd_en})`;
  document.querySelector("#walk-after").textContent = `${formatMinutes(district.walk_after_max)} or less`;
}

// One walking-time bar; the width is set by CSS from --w, so it can grow with an animation
function barHTML(min, kind, label) {
  const width = Math.max(1.5, (Math.min(min, BAR_MAX_MIN) / BAR_MAX_MIN) * 100);
  const cut = min > BAR_MAX_MIN ? '<span class="bar-cut" aria-hidden="true">≫</span>' : "";
  return `
    <div class="bar-row">
      <span class="bar-label">${label}</span>
      <span class="bar-track" aria-hidden="true">
        <span class="bar bar-${kind}" style="--w: ${width.toFixed(1)}%"></span>${cut}
        <span class="bar-five"></span>
      </span>
      <span class="bar-value ${kind}-text">${formatMinutes(min)}</span>
    </div>`;
}

// Two small icons, same line style: a walking person (close enough) and a cup (big enough)
const ICON_WALK = '<svg class="reason-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4" r="2" fill="currentColor"/><path d="M10 22l2-7 3 3v6M8 12l3-4h3l2 4 3 1M11 8l-1 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_CUP = '<svg class="reason-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h12l-1.5 16h-9zM9 6l1-4h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

// A bar for "how many bubble-tea cups the bins nearby can hold" (100% = all of them)
function cupBarHTML(pct, kind, label) {
  const text = pct >= 100 ? "all cups" : `${pct}% of cups`;
  return `
    <div class="bar-row">
      <span class="bar-label">${label}</span>
      <span class="bar-track" aria-hidden="true">
        <span class="bar bar-${kind}" style="--w: ${Math.max(1.5, pct)}%"></span>
        <span class="bar-full"></span>
      </span>
      <span class="bar-value ${kind}-text">${text}</span>
    </div>`;
}

// Why bins are added, in two parts: closer (walking time) and bigger (room for the crowds)
function reasonsHTML(bd) {
  const closer = isOverFive(bd.walk_now)
    ? `<div class="reason">
         <span class="reason-label">${ICON_WALK} Closer${bd.add_close ? ` <span class="reason-add">+${bd.add_close}</span>` : ""}</span>
         <div>${barHTML(bd.walk_now, "now", "2026")}${barHTML(bd.walk_after, "after", "With new bins")}</div>
       </div>`
    : `<div class="reason">
         <span class="reason-label">${ICON_WALK} Closer</span>
         <p class="reason-fine">Already within 5 min (${formatMinutes(bd.walk_now)})</p>
       </div>`;

  const bigger = bd.visitors_per_day
    ? `<div class="reason">
         <span class="reason-label">${ICON_CUP} Bigger${bd.add_big ? ` <span class="reason-add">+${bd.add_big}</span>` : ""}</span>
         <div>${cupBarHTML(bd.cups_now_pct, "now", "2026")}${cupBarHTML(bd.cups_after_pct, "after", "With new bins")}
           <p class="reason-note">≈ ${bd.visitors_per_day.toLocaleString("en-US")} visitors a day; one bubble-tea cup each</p></div>
       </div>`
    : `<div class="reason">
         <span class="reason-label">${ICON_CUP} Bigger</span>
         <p class="reason-note">No visitor data for this area</p>
       </div>`;

  return closer + bigger;
}

function fillBusinessDistricts(rows) {
  const list = document.querySelector("#bd-list");
  const needs = rows.filter((bd) => bd.needsBins);
  const ok = rows.filter((bd) => !bd.needsBins);

  list.innerHTML = needs.map((bd) => `
    <li class="bd-row">
      <div class="bd-row-head">
        <span class="bd-num" aria-hidden="true">${bd.number}</span>
        <span class="bd-name">${bd.name_en}</span>
        ${bd.add > 0
          ? `<span class="badge badge-add">+${bd.add} bin${bd.add === 1 ? "" : "s"}</span>`
          : '<span class="badge badge-help">Helped by bins nearby</span>'}
      </div>
      ${reasonsHTML(bd)}
    </li>`).join("");

  // Business districts that are already fine: one short line, not full rows
  const okLine = document.querySelector("#bd-ok");
  okLine.hidden = ok.length === 0;
  document.querySelector(".bar-key").hidden = needs.length === 0;
  okLine.innerHTML = `<span class="bd-ok-title">Already within a 5-minute walk</span> ` +
    ok.map((bd) => `<span class="bd-ok-item"><span class="bd-num bd-num-ok" aria-hidden="true">${bd.number}</span>${bd.name_en}</span>`).join(" · ");
}

function openDistrict(district) {
  if (explore.zooming) return;
  stopTapHint();   // the reader found it; no more hints
  const path = explore.svg.querySelector(`path[data-district="${district.district}"]`);

  // Business districts with places we checked: worst first, the ones needing bins before the fine ones
  const rows = explore.businessDistricts
    .filter((bd) => bd.district === district.district && bd.walk_now !== null)
    .map((bd) => ({ ...bd, needsBins: isOverFive(bd.walk_now) || bd.add > 0 }))
    .sort((a, b) => (b.needsBins - a.needsBins) || (b.walk_now - a.walk_now));
  rows.forEach((bd, index) => { bd.number = index + 1; });

  explore.current = district;
  explore.svg.classList.add("is-zoomed");
  explore.svg.querySelectorAll("path").forEach((p) => p.classList.toggle("is-active", p === path));
  highlightDistrict(district);
  drawMarkers(rows);

  fillCard(district, rows.length);
  fillKey(district);
  fillBusinessDistricts(rows);

  document.querySelector("#taipei-panel").hidden = true;
  document.querySelector("#district-panel").hidden = false;
  document.querySelector("#back-button").hidden = false;
  document.querySelector("#legend-bd").hidden = false;
  document.querySelector(".map-hint").textContent = "Numbers on the map match the list.";
  document.querySelector("#district-title").textContent = districtName(district);
  document.querySelector("#explore-status").textContent =
    `Showing ${districtName(district)}. Suggested: about ${district.add} more bin sets.`;

  zoomTo(districtBox(path), () => {
    const card = document.querySelector("#district-card");
    card.hidden = false;
    placeCard();
    document.querySelector("#district-title").focus();
  });
}

function closeDistrict() {
  if (!explore.current || explore.zooming) return;
  const left = explore.current;
  explore.current = null;

  explore.svg.classList.remove("is-zoomed");
  explore.svg.querySelectorAll("path").forEach((p) => p.classList.remove("is-active"));
  highlightDistrict(null);
  removeMarkers();

  document.querySelector("#district-card").hidden = true;
  document.querySelector("#taipei-panel").hidden = false;
  document.querySelector("#district-panel").hidden = true;
  document.querySelector("#back-button").hidden = true;
  document.querySelector("#legend-bd").hidden = true;
  document.querySelector(".map-hint").textContent = "Tap a district to explore.";
  document.querySelector("#explore-status").textContent = "Back to the Taipei map.";

  document.querySelector("#district-select").value = "";
  zoomTo(explore.fullViewBox, () => {
    // Focus returns to the district the reader just left (spec I4)
    const path = explore.svg.querySelector(`path[data-district="${left.district}"]`);
    if (path) path.focus();
  });
}

// ---------- Start ----------

async function initExplore() {
  const mapBox = document.querySelector("#map");
  try {
    const [svgText, districts, businessDistricts, bins, change, model] = await Promise.all([
      loadText("data/taipei-districts.svg"),
      loadJSON("data/districts.json"),
      loadJSON("data/business_districts.json"),
      loadJSON("data/bins.json"),
      loadJSON("data/bins_change.json"),
      loadJSON("data/bin_model.json"),
    ]);

    explore.districts = districts;
    explore.businessDistricts = businessDistricts;
    change.summary.forEach((row) => { explore.change[row.district] = row; });

    mapBox.innerHTML = svgText;
    explore.svg = mapBox.querySelector("svg");
    const vb = explore.svg.viewBox.baseVal;
    explore.fullViewBox = { x: vb.x, y: vb.y, w: vb.width, h: vb.height };

    drawBins(explore.svg, bins);
    drawSuggested(explore.svg, model.suggested);
    resizeDots(vb.width);

    setupDistrictPaths();
    fillDistrictSelect();
    startTapHint();

    document.querySelector("#back-button").addEventListener("click", closeDistrict);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeDistrict();
    });

    // Resize dots (and move the card) when the window changes size
    window.addEventListener("resize", () => {
      resizeDots(explore.svg.viewBox.baseVal.width);
      if (explore.current) placeCard();
    });
  } catch (error) {
    console.error(error);
    mapBox.innerHTML = '<p class="map-status">Couldn\'t load the data. Please refresh.</p>';
  }
}

initExplore();