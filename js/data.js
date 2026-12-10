// data.js — load files with async/await (course W6).
// Every other file calls these two helpers instead of fetch() directly.

async function loadJSON(path) {
  const response = await fetch(path);
  if (!response.ok) {
    // fetch() does not throw on 404, so we check it ourselves (spec E1)
    throw new Error(`Could not load ${path} (${response.status})`);
  }
  return response.json();
}

async function loadText(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Could not load ${path} (${response.status})`);
  }
  return response.text();
}