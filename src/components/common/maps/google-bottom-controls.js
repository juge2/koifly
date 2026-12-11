const MAP_TYPES = [
  { value: 'roadmap', label: 'Map' },
  { value: 'satellite', label: 'Satellite' },
  { value: 'terrain', label: 'Terrain' },
  { value: 'hybrid', label: 'Hybrid' }
];

const FULLSCREEN_ICON = '/static/icons/map-fullscreen.svg';
const FULLSCREEN_EXIT_ICON = '/static/icons/map-fullscreen-exit.svg';


/**
 * Builds the Google Maps bottom-center controls: a map type dropdown and a
 * fullscreen toggle to its right. Replacing the native controls lets both sit
 * together at the bottom without the dropdown menu opening outside the map.
 * @param {object} options
 * @param {string} options.mapType - current Google map type id
 * @param {function} options.onMapTypeChange
 * @param {function} options.onToggleFullscreen
 * @returns {{container: HTMLDivElement, fullscreenButton: HTMLButtonElement, fullscreenIcon: HTMLImageElement}}
 */
export default function createGoogleBottomControls({ mapType, onMapTypeChange, onToggleFullscreen }) {
  const container = document.createElement('div');
  container.className = 'x-google-bottom-controls';

  const select = document.createElement('select');
  select.className = 'x-google-map-type';
  select.title = 'Map type';
  select.setAttribute('aria-label', 'Map type');

  MAP_TYPES.forEach(({ value, label }) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  });

  if (MAP_TYPES.some(({ value }) => value === mapType)) {
    select.value = mapType;
  }
  select.addEventListener('change', () => onMapTypeChange(select.value));
  container.appendChild(select);

  const fullscreenButton = document.createElement('button');
  fullscreenButton.type = 'button';
  fullscreenButton.className = 'x-google-fullscreen';
  fullscreenButton.title = 'Toggle fullscreen view';
  fullscreenButton.setAttribute('aria-label', 'Toggle fullscreen view');

  const fullscreenIcon = document.createElement('img');
  fullscreenIcon.src = FULLSCREEN_ICON;
  fullscreenIcon.alt = '';
  fullscreenButton.appendChild(fullscreenIcon);
  fullscreenButton.addEventListener('click', onToggleFullscreen);
  container.appendChild(fullscreenButton);

  // Keep control clicks from reaching the map.
  ['click', 'mousedown', 'mouseup', 'dblclick', 'touchstart'].forEach(eventName => {
    container.addEventListener(eventName, event => event.stopPropagation());
  });

  return { container, fullscreenButton, fullscreenIcon };
}


/**
 * @param {HTMLButtonElement} button
 * @param {HTMLImageElement} icon
 * @param {boolean} isFullscreen
 */
export function updateFullscreenControl(button, icon, isFullscreen) {
  button.title = isFullscreen ? 'Exit fullscreen' : 'Toggle fullscreen view';
  button.setAttribute(
    'aria-label',
    isFullscreen ? 'Exit fullscreen' : 'Toggle fullscreen view'
  );
  icon.src = isFullscreen ? FULLSCREEN_EXIT_ICON : FULLSCREEN_ICON;
}
