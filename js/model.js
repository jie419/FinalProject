// model.js — "How many bins would fix it?" on the Taipei overview.
// The numbers are worked out in Python (build_model.py) and saved in data/bin_model.json;
// this file only shows them. The green dots on the map are drawn by map.js.

async function initModel() {
  try {
    const model = await loadJSON("data/bin_model.json");
    const t = model.totals;
    const share = Math.round((t.rows_after_best / t.rows_2020) * 100);

    document.querySelector("#model-add").textContent = `About ${t.add_best}`;
    document.querySelector("#model-summary").innerHTML =
      `<span class="ok">Shown in green on the map.</span> ` +
      `Even then, Taipei would have ${t.rows_after_best.toLocaleString("en-US")} street bins: ` +
      `under half of the 2020 total (${share}%). It's about where bins are, not only how many.`;
  } catch (error) {
    console.error(error);
    document.querySelector("#model-summary").textContent = "Couldn't load this estimate. Please refresh.";
  }
}

initModel();