// charts.js — four Chart.js charts in a swipeable row (Taipei layer only), in story order:
// 1. sets of bins citywide (official) → 2. every district lost bins (2020 → 2026)
// 3. so people walk far (longest walk per district) → 4. even where the crowds go (visitors vs. walk)
// Docs: chartjs.org/docs/latest. The slides use the Swiper library (swiperjs.com).
// Numbers are written on charts 1–3 (phones have no hover); chart 4 shows one share on the chart.

// Read the colors from the CSS tokens, so charts and page always match
function cssColor(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// Red = over 5 min, green = within 5 min (the legend under each chart says so in words)
function colorForMinutes(min) {
  return Number(min.toFixed(1)) > 5 ? cssColor("--color-accent") : cssColor("--color-ok");
}

// A dashed line at 5 minutes on the x axis (a tiny inline plugin; the legend explains it)
const fiveMinuteLine = {
  id: "fiveMinuteLine",
  afterDatasetsDraw(chart) {
    const { ctx, chartArea } = chart;
    const x = chart.scales.x.getPixelForValue(5);
    ctx.save();
    ctx.strokeStyle = cssColor("--color-text");
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};

// Numbers written on the chart, so phone readers (no hover) can read them too.
// format(value) → text; place: "above" for line points, "end" for horizontal bars.
function valueLabels(format, place) {
  return {
    id: "valueLabels",
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.font = "700 11px " + cssColor("--font-main");
      ctx.fillStyle = cssColor("--color-text");
      chart.getDatasetMeta(0).data.forEach((el, i) => {
        const text = format(chart.data.datasets[0].data[i]);
        if (place === "end") {
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(text, el.x + 4, el.y);
        } else {
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(text, el.x, el.y - 6);
        }
      });
      ctx.restore();
    },
  };
}

// Every chart lives in a box with a fixed height, so the slides line up
const sharedOptions = { responsive: true, maintainAspectRatio: false };

// 1. Official sets citywide
function drawOfficialChart() {
  const labels = ["2022", "2023", "2024", "End of 2025", "Aug 2026"];
  const values = [2000, 1982, 1956, 1682, 806];

  new Chart(document.querySelector("#chart-official"), {
    type: "line",
    data: {
      labels,
      datasets: [{
        data: values,
        borderColor: cssColor("--color-accent"),
        backgroundColor: cssColor("--color-accent"),
        pointRadius: 4,
      }],
    },
    options: {
      ...sharedOptions,
      layout: { padding: { top: 18, left: 8, right: 16 } },   // room for the numbers above the dots
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, grace: "8%", ticks: { maxTicksLimit: 5 } } },   // grace: headroom for the labels
    },
    plugins: [valueLabels((v) => v.toLocaleString("en-US"), "above")],
  });

  document.querySelector("#chart-official-text").textContent =
    labels.map((l, i) => `${l}: ${values[i].toLocaleString("en-US")} sets`).join("; ") + ".";
}

// 2. Every district, 2020 → 2026 (a "slope chart": a line chart with two points per district)
// District names sit in an aligned list on the right, one row each (no overlap);
// a thin line joins each 2026 dot to its row.
const sideLabels = {
  id: "sideLabels",
  afterDatasetsDraw(chart) {
    const { ctx, chartArea } = chart;
    const items = chart.data.datasets.map((ds, i) => ({
      name: ds.label,
      from: ds.data[0],
      to: ds.data[1],
      point: chart.getDatasetMeta(i).data[1],
    })).sort((a, b) => b.to - a.to);                       // same order as the dots, top to bottom

    const rowHeight = (chartArea.bottom - chartArea.top) / (items.length - 1);
    const nameX = chartArea.right + 18;                    // one aligned column of names

    ctx.save();
    ctx.font = "11px " + cssColor("--font-main");
    ctx.textBaseline = "middle";
    items.forEach((item, i) => {
      const y = chartArea.top + i * rowHeight;
      ctx.strokeStyle = cssColor("--color-line");          // leader line: dot → row
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(item.point.x + 4, item.point.y);
      ctx.lineTo(nameX - 4, y);
      ctx.stroke();
      ctx.fillStyle = cssColor("--color-text");
      ctx.textAlign = "left";
      ctx.fillText(item.name, nameX, y);
    });
    ctx.restore();
  },
};

function drawChangeChart(districts, change) {
  const rows = districts.map((d) => ({ name: d.district_en, ...change[d.district] }));

  new Chart(document.querySelector("#chart-change"), {
    type: "line",
    data: {
      labels: ["2020", "2026"],
      datasets: rows.map((r) => ({
        label: r.name,
        data: [r.y2020, r.y2026],
        borderColor: "rgba(196, 0, 15, 0.55)",             // lighter lines: less visual noise
        backgroundColor: cssColor("--color-accent"),
        borderWidth: 1.5,
        pointRadius: 2.5,
      })),
    },
    options: {
      ...sharedOptions,
      layout: { padding: { right: 88, top: 6, bottom: 6 } },   // room for the names on the right
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (item) => `${item.dataset.label}: ${item.raw}` } },
      },
      scales: {
        x: { offset: false, grid: { display: false } },
        y: {
          beginAtZero: true,
          max: 250,
          // a light line every 10 bins so readers can find each value; numbers only every 50
          ticks: { stepSize: 10, autoSkip: false, callback: (v) => (v % 50 === 0 ? v : "") },
          grid: { color: (ctx) => (ctx.tick.value % 50 === 0 ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.04)") },
        },
      },
    },
    plugins: [sideLabels],
  });

  document.querySelector("#chart-change-text").textContent =
    rows.map((r) => `${r.name}: ${r.y2020} → ${r.y2026}`).join("; ") + ".";
}

// 3. Longest walk per district
function drawFarthestChart(districts, points) {
  const rows = [...districts].sort((a, b) => b.farthest_walk_min - a.farthest_walk_min);
  const placeEn = (name) => (points.find((p) => p.name === name) || {}).name_en || name;

  new Chart(document.querySelector("#chart-farthest"), {
    type: "bar",
    data: {
      labels: rows.map((d) => d.district_en),
      datasets: [{
        data: rows.map((d) => d.farthest_walk_min),
        backgroundColor: rows.map((d) => colorForMinutes(d.farthest_walk_min)),
        borderRadius: 3,
      }],
    },
    options: {
      ...sharedOptions,
      indexAxis: "y",   // horizontal bars: district names stay readable on phones
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => {
              const d = rows[item.dataIndex];
              return `${placeEn(d.farthest_point)}: ${d.farthest_walk_min.toFixed(1)} min`;
            },
          },
        },
      },
      layout: { padding: { right: 34 } },               // room for the numbers at the bar ends
      scales: {
        x: { beginAtZero: true, ticks: { maxTicksLimit: 6 } },
        y: { grid: { display: false }, ticks: { autoSkip: false, font: { size: 11 } } },
      },
    },
    plugins: [fiveMinuteLine, valueLabels((v) => v.toFixed(1), "end")],
  });

  document.querySelector("#chart-farthest-text").textContent =
    rows.map((d) => `${d.district_en}: ${d.farthest_walk_min.toFixed(1)} min`).join("; ") + ".";
}

// 4. Visitors vs. walking time
function drawVisitorsChart(points) {
  const places = points
    .filter((p) => p.visitors.length > 0)
    .map((p) => ({
      x: p.walk_min,
      y: Math.max(...p.visitors.map((v) => v.monthly_visitors)),
      name: p.name_en,
    }));

  const over = places.filter((p) => Number(p.x.toFixed(1)) > 5).length;
  const share = Math.round((over / places.length) * 100);

  // A note on the chart: how many of these busy places are more than 5 minutes from a bin today
  const shareNote = {
    id: "shareNote",
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const x = chartArea.right - 8;                       // top-right corner: no dots there
      const y = chartArea.top + 6;
      ctx.save();
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillStyle = cssColor("--color-accent");
      ctx.font = "900 22px " + cssColor("--font-main");
      ctx.fillText(`${share}%`, x, y);
      ctx.font = "11px " + cssColor("--font-main");
      ctx.fillStyle = cssColor("--color-text");
      ctx.fillText(`of these ${places.length} busy places are`, x, y + 28);
      ctx.fillText("more than 5 min from a bin today", x, y + 42);
      ctx.restore();
    },
  };

  new Chart(document.querySelector("#chart-visitors"), {
    type: "scatter",
    data: {
      datasets: [{
        data: places,
        backgroundColor: places.map((p) => colorForMinutes(p.x)),
        pointRadius: 4,
        pointHoverRadius: 6,
      }],
    },
    options: {
      ...sharedOptions,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => `${item.raw.name}: ${item.raw.x.toFixed(1)} min, ≈ ${item.raw.y.toLocaleString("en-US")} visitors a month`,
          },
        },
      },
      scales: {
        x: { beginAtZero: true, title: { display: true, text: "Minutes to a street bin" } },
        y: {
          type: "logarithmic",   // visitors range from thousands to millions
          title: { display: true, text: "Visitors a month" },
          ticks: { callback: (v) => ({ 1e4: "10k", 1e5: "100k", 1e6: "1M" }[v] || "") },
        },
      },
    },
    plugins: [fiveMinuteLine, shareNote],
  });

  document.querySelector("#chart-visitors-text").textContent =
    `${places.length} places have visitor data; ${over} of them are more than 5 minutes from a street bin.`;
}

// ---------- Chart slides (Swiper) ----------
// Swiper handles swiping on phones, dragging with a mouse, the arrows, the dots and the keyboard.
// Docs: swiperjs.com/swiper-api
function setupCarousel() {
  new Swiper(".chart-swiper", {
    grabCursor: true,                      // the mouse shows a "hand" you can drag with
    navigation: { nextEl: ".chart-swiper .swiper-button-next", prevEl: ".chart-swiper .swiper-button-prev" },
    pagination: { el: ".chart-swiper .swiper-pagination", clickable: true },
    keyboard: { enabled: true, onlyInViewport: true },   // ← → keys when the charts are on screen
    a11y: { enabled: true },               // screen readers hear "slide 2 of 4"
    on: {
      // Charts measure their box when they are drawn; make them measure again once the slides are laid out
      init: () => Object.values(Chart.instances).forEach((chart) => chart.resize()),
      slideChangeTransitionEnd: () => Object.values(Chart.instances).forEach((chart) => chart.resize()),
    },
  });
}

async function initCharts() {
  try {
    Chart.defaults.color = cssColor("--color-muted");
    Chart.defaults.borderColor = "rgba(0, 0, 0, 0.08)";
    Chart.defaults.font.family = cssColor("--font-main");

    const [districts, points, changeData] = await Promise.all([
      loadJSON("data/districts.json"),
      loadJSON("data/points.json"),
      loadJSON("data/bins_change.json"),
    ]);
    const change = {};
    changeData.summary.forEach((row) => { change[row.district] = row; });

    drawOfficialChart();
    drawChangeChart(districts, change);
    drawFarthestChart(districts, points);
    drawVisitorsChart(points);
    setupCarousel();
  } catch (error) {
    console.error(error);
    document.querySelector(".chart-carousel").insertAdjacentHTML(
      "beforeend", '<p class="map-status">Couldn\'t load the charts. Please refresh.</p>'
    );
  }
}

initCharts();