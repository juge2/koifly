/**
 * Builds the custom zoom control used by both 2D map providers, so the zoom
 * widget looks the same on Google Maps and OpenStreetMap.
 * @param {object} handlers
 * @param {function} handlers.onZoomIn
 * @param {function} handlers.onZoomOut
 * @returns {HTMLDivElement}
 */
export default function createZoomControl({ onZoomIn, onZoomOut }) {
  const container = document.createElement('div');
  container.className = 'map-widget-pill map-zoom-control';

  const createButton = (label, title, onClick) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'map-widget-button map-zoom-button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  };

  container.appendChild(createButton('+', 'Zoom in', onZoomIn));
  container.appendChild(createButton('\u2212', 'Zoom out', onZoomOut));

  return container;
}
