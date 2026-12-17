// story.js — storytelling lines: letters slide in from the left, in reading order,
// when the text scrolls into view. Effect studied from eugeniagrab.com (each letter sits in a
// clipping box, starts at opacity 0 and −100 % x, then moves to 0 over ~0.7 s, ~18 ms apart).
// Uses Anime.js v4 through the global `anime` object (landing.js already declared `animate`).

function splitIntoLetters(line) {
  const text = line.textContent.trim();
  const readable = document.createElement("span");
  readable.className = "sr-only";
  readable.textContent = text;
  line.appendChild(readable);
  line.textContent = "";

  text.split(" ").forEach((word, i, words) => {
    const wordSpan = document.createElement("span");
    wordSpan.className = "story-word";
    wordSpan.setAttribute("aria-hidden", "true");

    for (const letter of word) {
      const mask = document.createElement("span");
      mask.className = "story-mask";
      const char = document.createElement("span");
      char.className = "story-char";
      char.textContent = letter;
      mask.appendChild(char);
      wordSpan.appendChild(mask);
    }

    line.appendChild(wordSpan);
    if (i < words.length - 1) line.appendChild(document.createTextNode(" "));
  });
}

function initStory() {
  const story = document.querySelector(".story");
  if (!story) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) return;   // spec E6: plain text, no animation

  story.querySelectorAll(".story-line").forEach(splitIntoLetters);
  const chars = story.querySelectorAll(".story-char");

  // hide letters until the story is on screen
  anime.utils.set(chars, { opacity: 0, translateX: "-100%" });

  // IntersectionObserver tells us when an element enters the screen (MDN: Intersection Observer API)
  const observer = new IntersectionObserver((entries) => {
    if (!entries[0].isIntersecting) return;
    observer.disconnect();   // play once

    anime.animate(chars, {
      opacity: [0, 1],
      translateX: ["-100%", "0%"],
      duration: 700,
      ease: "outCubic",
      delay: anime.stagger(14),   // reading order, letter by letter (~2.5 s for all lines)
    });
  }, { threshold: 0.2 });

  observer.observe(story);
}

initStory();