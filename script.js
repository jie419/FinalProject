// anime.js is used for smooth transitions when zooming into districts
const { animate } = anime;
async function loadData() {
  try {
    // shopping_areas.json holds shopping areas data
    const response = await fetch('./data/shopping_areas.json');
    const data = await response.json();
    console.log('data loaded', data);

    return data;
  } catch (error) {
    console.error('Failed to load data:', error);
    throw new Error('Could not load data. Is the page running in Live Server?');
  }
}
async function init() {
// Charts and button by areas
  const areas = await loadData();
  const svgResponse = await fetch('./data/taipei-districts.svg');
  const svgText = await svgResponse.text();
  document.querySelector('#map').innerHTML = svgText;
  const districtPaths = document.querySelectorAll('#map path');
  const svg = document.querySelector('#map svg');
  const fullView = svg.getAttribute('viewBox');

document.querySelector('#back-button').addEventListener('click', () => {
  animate(svg, {
    viewBox: fullView,
    duration: 800,
    ease: 'inOutQuad'
  });
});
  districtPaths.forEach((path) => {
  path.addEventListener('click', () => {
    const district = path.getAttribute('data-district');
    console.log(`Clicked on district: ${district}`);
    const box = path.getBBox();
  //svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  animate(svg, {
  viewBox: `${box.x} ${box.y} ${box.width} ${box.height}`,
  duration: 800,
  ease: 'inOutQuad'
});

  });
});

}

init();