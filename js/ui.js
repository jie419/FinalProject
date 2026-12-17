// ui.js — small page-wide helpers.

// Back to top: a round button in the bottom-right corner, shown once the reader has scrolled
// past the first screen. It is a normal link to #top, so it also works without JavaScript.
function setupBackToTop() {
  const button = document.querySelector("#back-to-top");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function update() {
    button.hidden = window.scrollY < window.innerHeight * 0.8;
  }

  button.addEventListener("click", (event) => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  });

  window.addEventListener("scroll", update, { passive: true });
  update();
}

setupBackToTop(); 