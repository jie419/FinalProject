// landing.js — landing map: 2020 bins (ink) slowly change into 2026 bins (red), looping.
// The year and the number change together with the dots. A pause button sits on the map.
//
// How the animation works:
// One Anime.js timer runs a 8.6-second loop. On every frame it gives us the time
// inside the loop, and render(time) decides what the map should look like at that time.
// Because the picture depends only on the time, every loop looks exactly the same,
// and pausing or jumping to a time always shows a matching year, number and dots.
// Anime.js v4 (UMD): createTimer — docs: animejs.com/documentation/timer
const { createTimer } = anime;

const SVG_NS = "http://www.w3.org/2000/svg";
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Loop plan (milliseconds)
const HOLD_2020 = 2000;   // 0–2 s     2020, 1,811 bins
const CHANGE = 3000;      // 2–5 s     slow change: number counts down, dots cross-fade
const HOLD_2026 = 3000;   // 5–8 s     2026, 661 bins
const RESET = 600;        // 8–8.6 s   quick fade back to 2020
const LOOP = HOLD_2020 + CHANGE + HOLD_2026 + RESET;

// Draw one group of dots inside the SVG and return the group (<g>)
function drawDots(svg, points, className, radius) {
  const group = document.createElementNS(SVG_NS, "g");
  group.setAttribute("class", className);

  points.forEach(([x, y]) => {
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", y);
    dot.setAttribute("r", radius);
    group.appendChild(dot);
  });

  svg.appendChild(group);
  return group;
}

// Dots should look about 2.5 px on screen at any map size (RWD)
function dotRadius(svg) {
  const viewBoxWidth = svg.viewBox.baseVal.width;
  const screenWidth = svg.getBoundingClientRect().width;
  return 2.5 * (viewBoxWidth / screenWidth);
}

// Slow at the start and the end, faster in the middle (same curve as Anime.js "inOutSine")
function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function showCount(count) {
  document.querySelector("#landing-count").textContent = count.toLocaleString("en-US");
}

function showYear(year) {
  document.querySelector("#landing-year").textContent = year;
  document.querySelector(".landing-label").classList.toggle("is-2026", year === 2026);
}

// Decide the whole picture from the time inside the loop
function render(time, group2020, group2026, data) {
  let show2026;   // 0 = all 2020 dots, 1 = all 2026 dots
  let count;
  let year;

  if (time < HOLD_2020) {
    show2026 = 0;
    count = data.count2020;
    year = 2020;
  } else if (time < HOLD_2020 + CHANGE) {
    show2026 = easeInOutSine((time - HOLD_2020) / CHANGE);
    count = Math.round(data.count2020 + (data.count2026 - data.count2020) * show2026);
    year = 2020;                                    // the year switches when the count reaches 661
  } else if (time < HOLD_2020 + CHANGE + HOLD_2026) {
    show2026 = 1;
    count = data.count2026;
    year = 2026;
  } else {
    show2026 = 1 - (time - HOLD_2020 - CHANGE - HOLD_2026) / RESET;
    count = data.count2020;
    year = 2020;
  }

  // Fade the two groups, not 2,444 single dots: much smoother for the browser
  group2020.style.opacity = 1 - show2026;
  group2026.style.opacity = show2026;
  showCount(count);
  showYear(year);
}

function setupPauseButton(timer) {
  const button = document.querySelector("#landing-pause");

  function showState() {
    button.textContent = timer.paused ? "▶ Play" : "❚❚ Pause";
    button.setAttribute("aria-label", timer.paused ? "Play the map animation" : "Pause the map animation");
  }

  button.addEventListener("click", () => {
    if (timer.paused) {
      timer.play();
    } else {
      timer.pause();
    }
    showState();
  });

  showState();
}

async function initLanding() {
  const mapBox = document.querySelector("#landing-map");
  try {
    const [svgText, data] = await Promise.all([
      loadText("data/taipei-districts.svg"),
      loadJSON("data/bins_2020_2026.json"),
    ]);
    mapBox.innerHTML = svgText;
    const svg = mapBox.querySelector("svg");
    svg.setAttribute("aria-hidden", "true");   // screen readers get the legend text instead

    const r = dotRadius(svg);
    const group2020 = drawDots(svg, data.y2020, "dots-2020", r);
    const group2026 = drawDots(svg, data.y2026, "dots-2026", r);
    render(0, group2020, group2026, data);

    const timer = createTimer({
      duration: LOOP,
      loop: true,
      autoplay: !reduceMotion,
      onUpdate: (self) => render(self.iterationCurrentTime, group2020, group2026, data),
    });

    if (reduceMotion) {
      // spec E6: don't autoplay; show the 2026 comparison and let the reader press Play
      timer.seek(HOLD_2020 + CHANGE + 1000);
      render(HOLD_2020 + CHANGE + 1000, group2020, group2026, data);
    }
    setupPauseButton(timer);
  } catch (error) {
    console.error(error);
    mapBox.innerHTML = '<p class="map-status">Couldn\'t load the data. Please refresh.</p>';
  }
}

initLanding();