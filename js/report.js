// report.js — "Report to 1999" and "Copy link" (spec 1.3, I8, I9, E4, E5).
// 1999.gov.taipei can't be pre-filled from a link, so we copy a short report for the reader,
// open the 1999 site in a new tab, and show a note that says what to do next.

const reportToast = {
  box: document.querySelector("#toast"),
  title: document.querySelector("#toast .toast-title"),
  text: document.querySelector("#toast-text"),
  timer: null,
};

// Where the reader was: the game's business district, the open district, or just Taipei
function reportPlace() {
  const fromGame = document.querySelector("#game").dataset.place;
  if (fromGame) return fromGame;
  if (typeof explore !== "undefined" && explore.current) return `${explore.current.district_en} District`;
  return "Taipei";
}

// Written from the reader's experience, not from our numbers (spec 1.3)
function reportText() {
  return `I couldn't find anywhere to throw away my trash near ${reportPlace()}, Taipei. ` +
    "Please add pedestrian trash bins in this area.";
}

function showToast(title, text, stay) {
  reportToast.title.textContent = title;
  reportToast.text.textContent = text;
  reportToast.box.hidden = false;
  clearTimeout(reportToast.timer);
  if (!stay) reportToast.timer = setTimeout(() => { reportToast.box.hidden = true; }, 8000);
}

// Copy, or select the text so the reader can copy it by hand (spec E4)
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    return false;
  }
}

async function report() {
  const text = reportText();
  const copied = await copyText(text);
  window.open("https://1999.gov.taipei/", "_blank", "noopener");   // if blocked, the toast has a link (E5)

  if (copied) {
    showToast("Copied! Paste it into the 1999 form that just opened in a new tab. The city replies to every case.", text, false);
  } else {
    showToast("Press Ctrl/Cmd + C to copy this, then paste it into the 1999 form.", text, true);
    const range = document.createRange();
    range.selectNodeContents(reportToast.text);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  }
}

async function copyLink() {
  const copied = await copyText(window.location.href);
  showToast(copied ? "Link copied." : "Press Ctrl/Cmd + C to copy the link.", window.location.href, !copied);
}

document.querySelectorAll(".report-button").forEach((b) => b.addEventListener("click", report));
document.querySelectorAll(".copy-link-button").forEach((b) => b.addEventListener("click", copyLink));
document.querySelector("#toast .toast-close").addEventListener("click", () => { reportToast.box.hidden = true; });