import axios from 'axios';
import L from 'leaflet';
import createGoogleBottomControls, { updateFullscreenControl } from '../components/common/maps/google-bottom-controls';
import createZoomControl from '../components/common/maps/map-zoom-control';
import mapConstants from '../constants/map-constants';
import MapProviderService from '../services/map-provider-service';
import { findNearestTrackIndex } from './track-hover';

import 'leaflet/dist/leaflet.css';

require('../components/common/maps/map.less');


const DEFAULT_MARKER_ICON = L.divIcon({
  className: 'x-map-marker',
  iconSize: [18, 18],
  iconAnchor: [9, 9]
});

const REQUEST_TIMEOUT_MS = 10000;

/**
 * Converts `{lat, lng}` and Google style LatLng objects into a Leaflet LatLng.
 * The out-of-map sentinel (lat 90) is replaced with a valid position because
 * Web Mercator cannot project the poles.
 * @param {object} position
 * @returns {object} - Leaflet LatLng
 */
function toLatLng(position) {
  if (!position) {
    return null;
  }
  if (position.lat >= 90 || position.lat <= -90) {
    return L.latLng(mapConstants.CENTER.world.lat, position.lng || 0);
  }
  return L.latLng(position.lat, position.lng);
}

function toLatLngArray(points) {
  return (points || []).map(toLatLng);
}

function toCoordinateValue(value) {
  return value instanceof Function ? value() : value;
}

/**
 * Formats a Nominatim address object similarly to the Google geocoder output:
 * region (county or city), state and country.
 * @param {object} address - Nominatim address object
 * @returns {string}
 */
export function formatNominatimAddress(address) {
  const region = address.county || address.city || address.town ||
    address.village || address.municipality;
  // Nominatim sometimes repeats the state in a state district, avoid duplicates
  const state = address.state || address.state_code;
  const parts = [];

  [region, state, address.country].forEach(part => {
    if (part && parts.indexOf(part) === -1) {
      parts.push(part);
    }
  });

  return parts.length ? parts.join(', ') : mapConstants.UNKNOWN_ADDRESS;
}


const LeafletMapFacade = function() {
  this.map = null;
  this.tileLayer = null;
  this.mapType = null;
  this.bottomControls = null;
  this.fullscreenListener = null;
  this.fullscreenListenerMoz = null;
  this.flightTrack = null;
  this.flightOverlays = [];
  this.xcOverlays = [];
  this.noteMarkers = [];
  this.mediaMarkers = [];
  this.pickerMarker = null;
  this.pickerMapClickHandler = null;
  this.pickerLocationChangeHandler = null;
  this.pickerEnsureMarker = null;
  this.siteMarkers = {};
  this.siteInfowindows = {};
  this.infowindowOnClickFunctions = {};
};


LeafletMapFacade.prototype.createMap = function(htmlContainer, centerCoordinates, zoomLevel) {
  this.map = L.map(htmlContainer, {
    // Replaced by the shared zoom widget so both 2D providers look the same.
    zoomControl: false,
    attributionControl: true,
    worldCopyJump: true,
    maxZoom: 19
  });
  this.map.setView(
    toLatLng(centerCoordinates || mapConstants.CENTER.world),
    zoomLevel || mapConstants.ZOOM_LEVEL.world
  );

  this.setMapType(MapProviderService.getOsmMapType(), false);
  const fullscreenTarget = this.getFullscreenTarget();

  const zoomControl = L.control({ position: 'bottomleft' });
  zoomControl.onAdd = () => {
    const container = createZoomControl({
      onZoomIn: () => this.map.zoomIn(),
      onZoomOut: () => this.map.zoomOut()
    });
    L.DomEvent.disableClickPropagation(container);
    return container;
  };
  zoomControl.addTo(this.map);

  const bottomControls = createGoogleBottomControls({
    mapType: this.mapType,
    mapTypes: MapProviderService.getOsmMapTypes(),
    onMapTypeChange: mapType => this.setMapType(mapType),
    onToggleFullscreen: () => this.toggleFullscreen()
  });
  htmlContainer.appendChild(bottomControls.container);
  this.bottomControls = bottomControls;

  const updateFullscreen = () => {
    const isFullscreen = this.isFullscreenTarget(fullscreenTarget);
    if (fullscreenTarget && fullscreenTarget.classList) {
      fullscreenTarget.classList.toggle('x-map-fullscreen', isFullscreen);
    }
    updateFullscreenControl(
      bottomControls.fullscreenButton,
      bottomControls.fullscreenIcon,
      isFullscreen
    );
    if (this.map) {
      this.map.invalidateSize();
    }
  };
  this.fullscreenListener = updateFullscreen;
  document.addEventListener('fullscreenchange', updateFullscreen);
  document.addEventListener('mozfullscreenchange', updateFullscreen);
  this.fullscreenListenerMoz = updateFullscreen;
};


LeafletMapFacade.prototype.setMapType = function(mapType, persist = true) {
  if (!this.map) {
    return;
  }
  const layerConfig = MapProviderService.getOsmTileLayer(mapType);
  if (!layerConfig) {
    return;
  }

  if (this.tileLayer) {
    this.map.removeLayer(this.tileLayer);
  }
  this.tileLayer = L.tileLayer(layerConfig.url, {
    maxZoom: 19,
    maxNativeZoom: layerConfig.maxNativeZoom || 19,
    attribution: layerConfig.attribution
  }).addTo(this.map);
  this.mapType = layerConfig.value;

  if (this.bottomControls && this.bottomControls.select) {
    this.bottomControls.select.value = this.mapType;
  }
  if (persist) {
    MapProviderService.setOsmMapType(this.mapType);
  }
};


LeafletMapFacade.prototype.getFullscreenTarget = function() {
  const container = this.map && this.map.getContainer ? this.map.getContainer() : null;
  if (!container) {
    return null;
  }
  return (container.closest && container.closest('.flight-map-with-controls')) || container;
};


LeafletMapFacade.prototype.getFullscreenElement = function() {
  return document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.mozFullscreenElement ||
    null;
};


LeafletMapFacade.prototype.isFullscreenTarget = function(target) {
  return Boolean(target && this.getFullscreenElement() === target);
};


LeafletMapFacade.prototype.toggleFullscreen = function() {
  const target = this.getFullscreenTarget();
  if (!target) {
    return;
  }

  if (this.getFullscreenElement()) {
    const exit = document.exitFullscreen ||
      document.webkitExitFullscreen ||
      document.mozCancelFullScreen;
    if (exit) {
      const result = exit.call(document);
      if (result && result.catch) {
        result.catch(() => {});
      }
    }
  } else {
    const request = target.requestFullscreen ||
      target.webkitRequestFullscreen ||
      target.mozRequestFullScreen;
    if (request) {
      const result = request.call(target);
      if (result && result.catch) {
        result.catch(() => {});
      }
    }
  }
};


LeafletMapFacade.prototype.createMarker = function(siteId, position, draggable = false, changeInfowindowContent = undefined) {
  this.siteMarkers[siteId] = L.marker(toLatLng(position), {
    draggable: Boolean(draggable),
    icon: DEFAULT_MARKER_ICON
  }).addTo(this.map);

  if (draggable) {
    this.addMarkerMoveEventListener(siteId, changeInfowindowContent);
  }
};

LeafletMapFacade.prototype.addMarkerMoveEventListener = function(siteId, changeInfowindowContent) {
  const marker = this.siteMarkers[siteId];

  marker.on('dragstart', () => {
    this.closeInfowindow(siteId);
  });
  marker.on('dragend', () => {
    this.moveMarker(marker.getLatLng(), siteId, changeInfowindowContent);
  });
  this.map.on('click', event => {
    this.moveMarker(event.latlng, siteId, changeInfowindowContent);
  });
};

LeafletMapFacade.prototype.moveMarker = function(latLng, siteId, changeInfowindowContent) {
  this.closeInfowindow(siteId);
  const position = toLatLng(latLng);
  this.siteMarkers[siteId].setLatLng(position);
  this.map.panTo(position);

  // Request position data for infowindow content update
  this
    .getPositionInfoPromise(position)
    .then(positionInfo => {
      changeInfowindowContent(positionInfo, this);
    });
};


LeafletMapFacade.prototype.createInfowindow = function(siteId, content, onClickFunc) {
  this.siteInfowindows[siteId] = L.popup({
    maxWidth: mapConstants.INFOWINDOW_WIDTH,
    autoPan: true
  }).setContent(content);

  if (onClickFunc) {
    this.infowindowOnClickFunctions[siteId] = onClickFunc;
  }
};

LeafletMapFacade.prototype.setInfowindowContent = function(siteId, content) {
  this.siteInfowindows[siteId].setContent(content);
};

LeafletMapFacade.prototype.openInfowindow = function(siteId) {
  const marker = this.siteMarkers[siteId];
  const position = marker ? marker.getLatLng() : this.map.getCenter();

  this.siteInfowindows[siteId].setLatLng(position).openOn(this.map);

  if (this.infowindowOnClickFunctions[siteId]) {
    // Add event listener to site link when current call stack finishes execution
    // and infowindow is rendered in the DOM.
    setTimeout(() => {
      const siteTitle = document.getElementById(`site-${siteId}`);
      if (siteTitle) {
        siteTitle.addEventListener('click', () => {
          this.infowindowOnClickFunctions[siteId]();
        });
      }
    }, 0);
  }
};

LeafletMapFacade.prototype.closeInfowindow = function(siteId) {
  const infowindow = this.siteInfowindows[siteId];
  if (infowindow) {
    infowindow.close();
  }
};

LeafletMapFacade.prototype.closeAllInfowindows = function() {
  Object.keys(this.siteInfowindows).forEach(siteId => {
    this.closeInfowindow(siteId);
  });
};

LeafletMapFacade.prototype.bindMarkerAndInfowindow = function(siteId) {
  // Add marker onclick event
  this.siteMarkers[siteId].on('click', () => {
    this.closeAllInfowindows();
    this.openInfowindow(siteId);
  });
};

LeafletMapFacade.prototype.clearSiteMarkers = function() {
  Object.keys(this.siteMarkers).forEach(siteId => {
    const marker = this.siteMarkers[siteId];
    if (marker) {
      marker.off();
      marker.remove();
    }
  });
  Object.keys(this.siteInfowindows).forEach(siteId => {
    const popup = this.siteInfowindows[siteId];
    if (popup && popup.remove) {
      popup.remove();
    }
  });
  this.siteMarkers = {};
  this.siteInfowindows = {};
  this.infowindowOnClickFunctions = {};
};

LeafletMapFacade.prototype.fitBounds = function(points, options = {}) {
  if (!this.map || !points || !points.length) {
    return;
  }
  const positions = points.map(toLatLng).filter(Boolean);
  if (!positions.length) {
    return;
  }
  const maxZoom = options.maxZoom || mapConstants.ZOOM_LEVEL.track;
  const padding = options.padding !== undefined ? options.padding : 30;
  const uniqueKeys = new Set(positions.map(position => `${position.lat}:${position.lng}`));
  if (uniqueKeys.size === 1) {
    this.map.setView(positions[0], maxZoom, { animate: false });
    return;
  }
  const bounds = L.latLngBounds(positions);
  if (bounds.isValid()) {
    this.map.fitBounds(bounds, { maxZoom, padding });
  }
};


LeafletMapFacade.prototype.removePickerMarker = function() {
  if (this.pickerMarker) {
    this.pickerMarker.off();
    this.pickerMarker.remove();
    this.pickerMarker = null;
  }
};

LeafletMapFacade.prototype.clearLocationPicker = function() {
  this.removePickerMarker();
  if (this.pickerMapClickHandler && this.map) {
    this.map.off('click', this.pickerMapClickHandler);
  }
  this.pickerMapClickHandler = null;
  this.pickerLocationChangeHandler = null;
  this.pickerEnsureMarker = null;
};

/**
 * Enables clicking/dragging a marker to pick coordinates.
 * @param {number|string} markerId
 * @param {{lat: number, lng: number}|null} position
 * @param {function({lat: number, lng: number})} onChange
 */
LeafletMapFacade.prototype.createLocationPicker = function(markerId, position, onChange) {
  this.clearLocationPicker();
  if (!this.map) {
    return;
  }
  this.pickerLocationChangeHandler = onChange;

  const ensureMarker = coords => {
    if (!coords || !this.map) {
      return;
    }
    const positionOnMap = toLatLng(coords);
    if (!this.pickerMarker) {
      this.pickerMarker = L.marker(positionOnMap, {
        draggable: true,
        zIndexOffset: 1500,
        icon: L.divIcon({
          className: 'location-picker-marker',
          html: '<span></span>',
          iconSize: [20, 28],
          iconAnchor: [10, 28]
        })
      }).addTo(this.map);
      this.pickerMarker.on('dragend', () => {
        if (!this.pickerMarker || !this.pickerLocationChangeHandler) {
          return;
        }
        const latLng = this.pickerMarker.getLatLng();
        this.pickerLocationChangeHandler({ lat: latLng.lat, lng: latLng.lng });
      });
    } else {
      this.pickerMarker.setLatLng(positionOnMap);
    }
  };
  this.pickerEnsureMarker = ensureMarker;

  this.pickerMapClickHandler = event => {
    if (!event || !event.latlng) {
      return;
    }
    const coords = { lat: event.latlng.lat, lng: event.latlng.lng };
    ensureMarker(coords);
    if (this.pickerLocationChangeHandler) {
      this.pickerLocationChangeHandler(coords);
    }
  };
  this.map.on('click', this.pickerMapClickHandler);

  if (position) {
    ensureMarker(position);
  }
};

LeafletMapFacade.prototype.movePickerMarker = function(position) {
  if (!this.pickerEnsureMarker) {
    return;
  }
  if (position) {
    this.pickerEnsureMarker(position);
  } else {
    this.removePickerMarker();
  }
};

LeafletMapFacade.prototype.recenterMap = function(center, zoom) {
  if (!this.map || !center) {
    return;
  }
  this.map.setView(toLatLng(center), zoom || this.map.getZoom(), { animate: false });
};

LeafletMapFacade.prototype.destroyMap = function() {
  this.clearLocationPicker();
  if (this.fullscreenListener) {
    document.removeEventListener('fullscreenchange', this.fullscreenListener);
    this.fullscreenListener = null;
  }
  if (this.fullscreenListenerMoz) {
    document.removeEventListener('mozfullscreenchange', this.fullscreenListenerMoz);
    this.fullscreenListenerMoz = null;
  }
  if (this.map) {
    this.map.off();
    this.map.remove();
    this.map = null;
  }
  this.tileLayer = null;
  this.mapType = null;
  this.bottomControls = null;
};


LeafletMapFacade.prototype.createFlightTrack = function(flightPoints) {
  this.trackPoints = (flightPoints || []).map(({ lat, lng }) => ({ lat, lng }));
  this.flightTrack = L.polyline(toLatLngArray(flightPoints), {
    color: '#FF0000',
    weight: 2,
    opacity: 1,
    interactive: false
  }).addTo(this.map);

  this.zoomToFlightTrack();
};

LeafletMapFacade.prototype.updateFlightTrack = function(flightPoints) {
  if (!this.flightTrack) {
    this.createFlightTrack(flightPoints);
    return;
  }

  this.trackPoints = (flightPoints || []).map(({ lat, lng }) => ({ lat, lng }));
  this.flightTrack.setLatLngs(toLatLngArray(flightPoints));
  this.zoomToFlightTrack();
};

/**
 * Enables "hover the track" support: the callback receives the nearest track
 * point index while the cursor is within a small pixel margin, or null when it
 * leaves the track or the map.
 * @param {function} handler
 * @param {number} [marginPx]
 */
LeafletMapFacade.prototype.setTrackHoverHandler = function(handler, marginPx = 10) {
  this.trackHoverHandler = handler;
  this.trackHoverMarginPx = marginPx;

  if (this.isTrackHoverBound) {
    return;
  }
  this.isTrackHoverBound = true;

  this.map.on('mousemove', event => {
    this.requestTrackHover(event.latlng.lat, event.latlng.lng);
  });
};

LeafletMapFacade.prototype.requestTrackHover = function(lat, lng) {
  this.pendingHoverPosition = { lat, lng };

  if (!window.requestAnimationFrame) {
    this.handleTrackHover(lat, lng);
    return;
  }
  if (this.hoverFrame) {
    return;
  }

  this.hoverFrame = window.requestAnimationFrame(() => {
    this.hoverFrame = null;
    const position = this.pendingHoverPosition;
    if (position) {
      this.handleTrackHover(position.lat, position.lng);
    }
  });
};

LeafletMapFacade.prototype.handleTrackHover = function(lat, lng) {
  if (!this.trackPoints || !this.map) {
    return;
  }
  const index = findNearestTrackIndex(
    this.trackPoints,
    lat,
    lng,
    this.map.getZoom(),
    this.trackHoverMarginPx
  );

  // Leaving the margin keeps the last hovered point in place.
  if (index !== null) {
    this.emitTrackHover(index);
  }
};

LeafletMapFacade.prototype.emitTrackHover = function(index) {
  if (this.lastTrackHoverIndex === index) {
    return;
  }
  this.lastTrackHoverIndex = index;
  if (this.trackHoverHandler) {
    this.trackHoverHandler(index);
  }
};


/**
 * Enables "click the track" support: the callback receives the nearest track
 * point index when the click is within a small pixel margin.
 * @param {function} handler
 * @param {number} [marginPx]
 */
LeafletMapFacade.prototype.setTrackClickHandler = function(handler, marginPx = 10) {
  this.trackClickHandler = handler;
  this.trackClickMarginPx = marginPx;

  if (this.isTrackClickBound) {
    return;
  }
  this.isTrackClickBound = true;

  this.map.on('click', event => {
    this.handleTrackClick(event.latlng.lat, event.latlng.lng);
  });
};

LeafletMapFacade.prototype.handleTrackClick = function(lat, lng) {
  if (!this.trackClickHandler || !this.trackPoints || !this.map) {
    return;
  }
  if (Date.now() < (this.suppressTrackClickUntil || 0)) {
    return;
  }
  const index = findNearestTrackIndex(
    this.trackPoints,
    lat,
    lng,
    this.map.getZoom(),
    this.trackClickMarginPx
  );
  if (index !== null) {
    this.trackClickHandler(index);
  }
};


LeafletMapFacade.prototype.zoomToFlightTrack = function() {
  if (!this.flightTrack) {
    return;
  }
  const bounds = this.flightTrack.getBounds();

  if (bounds.isValid()) {
    this.map.fitBounds(bounds, { maxZoom: 16 });
  }
};

/**
 * Pans the map to a selected track point when it is outside the current view.
 * Keeps the current zoom level so a zoomed-in view stays zoomed in.
 * @param {{lat: number, lng: number}} coords
 */
LeafletMapFacade.prototype.panToTrackPoint = function(coords) {
  if (!this.map || !coords) {
    return;
  }

  const position = toLatLng(coords);
  const bounds = this.map.getBounds && this.map.getBounds();
  if (bounds && bounds.contains(position)) {
    return;
  }
  if (this.map.panTo) {
    this.map.panTo(position);
  }
};

LeafletMapFacade.prototype.zoomToFlightTrackRange = function(startIndex, endIndex) {
  if (!this.flightTrack) {
    return;
  }

  const points = this.flightTrack.getLatLngs();
  const start = Math.max(0, startIndex);
  const end = Math.min(points.length - 1, endIndex);

  if (start > end) {
    return;
  }

  const bounds = L.latLngBounds(points.slice(start, end + 1));
  if (bounds.isValid()) {
    this.map.fitBounds(bounds, { maxZoom: 16 });
  }
};

LeafletMapFacade.prototype.clearFlightOverlays = function() {
  this.flightOverlays.forEach(overlay => overlay.remove());
  this.flightOverlays = [];
};

LeafletMapFacade.prototype.clearXcOverlays = function() {
  this.xcOverlays.forEach(overlay => overlay.remove());
  this.xcOverlays = [];
};

/**
 * Draws the selected XC profile's optimized route on top of the flight track.
 * @param {object|null} xcProfile - profile with a route array of {lat, lng, role, label}
 */
LeafletMapFacade.prototype.updateXcOverlay = function(xcProfile) {
  this.clearXcOverlays();

  if (!this.map || !xcProfile || !xcProfile.route || xcProfile.route.length < 2) {
    return;
  }

  const path = xcProfile.route.map(({ lat, lng }) => L.latLng(lat, lng));
  const routeOverlay = L.polyline(path, {
    color: '#1F95C7',
    weight: 4,
    opacity: 0.9,
    interactive: false
  }).addTo(this.map);
  this.xcOverlays.push(routeOverlay);

  if (xcProfile.category !== 'od') {
    const closingOverlay = L.polyline([path[path.length - 1], path[0]], {
      color: '#1F95C7',
      weight: 2,
      opacity: 0.8,
      dashArray: '8 8',
      interactive: false
    }).addTo(this.map);
    this.xcOverlays.push(closingOverlay);
  }

  let turnpointNumber = 0;
  xcProfile.route.forEach(point => {
    let label;

    if (point.role === 'start') {
      label = 'S';
    } else if (point.role === 'finish') {
      label = 'F';
    } else {
      turnpointNumber++;
      label = String(turnpointNumber);
    }

    const marker = L.marker(L.latLng(point.lat, point.lng), {
      icon: L.divIcon({
        className: 'xc-turnpoint-icon',
        html: label,
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      }),
      title: point.label,
      interactive: false
    }).addTo(this.map);
    this.xcOverlays.push(marker);
  });
};

LeafletMapFacade.prototype.updateFlightOverlays = function(trackCoords, circles, selectedThermal) {
  this.clearFlightOverlays();

  if (!this.map || !trackCoords || !circles) {
    return;
  }

  circles.forEach(circle => {
    const path = trackCoords.slice(circle.startIndex, circle.endIndex + 1);
    if (path.length < 2) {
      return;
    }

    const isSelected = selectedThermal &&
      circle.startIndex >= selectedThermal.startIndex &&
      circle.endIndex <= selectedThermal.endIndex;
    const overlay = L.polyline(toLatLngArray(path), {
      color: mapConstants.CIRCLE_COLORS[circle.type] || mapConstants.CIRCLE_COLORS.flat,
      opacity: isSelected ? 1 : 0.8,
      weight: isSelected ? 6 : 3,
      interactive: false
    }).addTo(this.map);

    this.flightOverlays.push(overlay);
  });
};

LeafletMapFacade.prototype.moveTrackMarker = function(coords) {
  if (!this.trackMarker) {
    this.trackMarker = L.marker(toLatLng(coords), {
      icon: DEFAULT_MARKER_ICON,
      interactive: false,
      zIndexOffset: 1000
    }).addTo(this.map);
  } else {
    this.trackMarker.setLatLng(toLatLng(coords));
  }
};


LeafletMapFacade.prototype.hideTrackMarker = function() {
  if (this.trackMarker) {
    this.trackMarker.remove();
    this.trackMarker = null;
  }
};


LeafletMapFacade.prototype.setNoteClickHandler = function(handler) {
  this.noteClickHandler = handler;
};

LeafletMapFacade.prototype.handleNoteMarkerClick = function(noteId) {
  this.suppressTrackClickUntil = Date.now() + 400;
  if (this.noteClickHandler) {
    this.noteClickHandler(noteId);
  }
};

/**
 * Shows small markers for anchored in-flight notes.
 * @param {Array<{id: string, lat: number, lng: number, label: string, title: string}>} notePoints
 */
LeafletMapFacade.prototype.updateNoteMarkers = function(notePoints) {
  this.clearNoteMarkers();

  if (!this.map || !notePoints || !notePoints.length) {
    return;
  }

  notePoints.forEach(point => {
    const marker = L.marker(toLatLng(point), {
      icon: L.divIcon({
        className: 'flight-note-map-marker',
        html: `<span>${String(point.label || '')}</span>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      }),
      title: point.title,
      zIndexOffset: 500
    }).addTo(this.map);
    marker.on('click', event => {
      if (event) {
        L.DomEvent.stopPropagation(event.originalEvent || event);
      }
      this.handleNoteMarkerClick(point.id);
    });
    this.noteMarkers.push(marker);
  });
};

LeafletMapFacade.prototype.clearNoteMarkers = function() {
  this.noteMarkers.forEach(marker => marker.remove());
  this.noteMarkers = [];
};


LeafletMapFacade.prototype.setMediaClickHandler = function(handler) {
  this.mediaClickHandler = handler;
};

LeafletMapFacade.prototype.handleMediaMarkerClick = function(mediaId) {
  this.suppressTrackClickUntil = Date.now() + 400;
  if (this.mediaClickHandler) {
    this.mediaClickHandler(mediaId);
  }
};

/**
 * Shows markers for media items with GPS coordinates.
 * @param {Array<{id: number, lat: number, lng: number, type: string, title: string}>} mediaPoints
 */
LeafletMapFacade.prototype.updateMediaMarkers = function(mediaPoints) {
  this.clearMediaMarkers();

  if (!this.map || !mediaPoints || !mediaPoints.length) {
    return;
  }

  mediaPoints.forEach(point => {
    let iconUrl = '/static/icons/media-file-marker.svg';
    if (point.type === 'photo') {
      iconUrl = '/static/icons/media-photo-marker.svg';
    } else if (point.type === 'video') {
      iconUrl = '/static/icons/media-video-marker.svg';
    }

    const marker = L.marker(toLatLng(point), {
      icon: L.icon({
        iconUrl,
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      }),
      title: point.title || 'Media',
      zIndexOffset: 600
    }).addTo(this.map);
    marker.on('click', event => {
      if (event) {
        L.DomEvent.stopPropagation(event.originalEvent || event);
      }
      this.handleMediaMarkerClick(point.id);
    });
    this.mediaMarkers.push(marker);
  });
};

LeafletMapFacade.prototype.clearMediaMarkers = function() {
  this.mediaMarkers.forEach(marker => marker.remove());
  this.mediaMarkers = [];
};


LeafletMapFacade.prototype.addSearchBarControl = function(siteId, changeInfowindowContent) {
  // Create control element
  const searchControl = document.createElement('div');
  this.createSearchControl(searchControl, siteId, changeInfowindowContent);
  searchControl.classList.add('x-leaflet-search');

  // Keep map clicks (marker move) from firing while using the search bar
  L.DomEvent.disableClickPropagation(searchControl);

  this.map.getContainer().appendChild(searchControl);
};

LeafletMapFacade.prototype.createSearchControl = function(containerDiv, siteId, changeInfowindowContent) {
  // Set CSS for the search control container
  containerDiv.className = 'search-control';

  // Set CSS for the search bar
  const searchBar = document.createElement('input');
  searchBar.setAttribute('id', 'search-bar');
  searchBar.setAttribute('type', 'textbox');
  searchBar.className = 'search-bar';
  searchBar.placeholder = 'type or drop a pin';
  containerDiv.appendChild(searchBar);

  // Set CSS for the search button
  const searchButton = document.createElement('div');
  searchButton.setAttribute('id', 'search_button');
  searchButton.className = 'search-button';
  searchButton.textContent = 'Search';
  containerDiv.appendChild(searchButton);

  // Add search event to search button
  searchButton.addEventListener('click', () => {
    this.searchAddress(siteId, changeInfowindowContent);
  });
  // Trigger search event if Enter key is pressed on search bar
  searchBar.addEventListener('keypress', event => {
    // event.keyCode will be deprecated, event.key === 'Enter' still isn't supported by all browsers
    if (event.keyCode === 13 || event.key === 'Enter') {
      event.preventDefault();
      this.searchAddress(siteId, changeInfowindowContent);
    }
  });
};

LeafletMapFacade.prototype.searchAddress = function(siteId, changeInfowindowContent) {
  const address = document.getElementById('search-bar').value;
  if (!address || !address.trim()) {
    return;
  }

  axios
    .get(`${MapProviderService.getNominatimUrl()}/search`, {
      params: {
        q: address,
        format: 'json',
        limit: 1
      },
      timeout: REQUEST_TIMEOUT_MS
    })
    .then(response => {
      const results = response.data;
      if (Array.isArray(results) && results.length) {
        const position = {
          lat: parseFloat(results[0].lat),
          lng: parseFloat(results[0].lon)
        };
        this.moveMarker(position, siteId, changeInfowindowContent);
      }
    })
    .catch(error => {
      if (process.env.NODE_ENV === 'development') {
        console.log(`Geocode was not successful for the following reason: ${error.message}`); // eslint-disable-line no-console
      }
    });
};


LeafletMapFacade.prototype.getPositionInfoPromise = function(latLng) {
  return Promise
    .all([
      this.getAddressPromise(latLng),
      this.getElevationPromise(latLng)
    ])
    .then(positionInfoElements => {
      return {
        address: positionInfoElements[0],
        elevation: positionInfoElements[1],
        coordinates: this.getCoordinatesString(latLng)
      };
    });
};


LeafletMapFacade.prototype.getAddressPromise = function(latLng) {
  const position = toLatLng(latLng);

  return axios
    .get(`${MapProviderService.getNominatimUrl()}/reverse`, {
      params: {
        lat: position.lat,
        lon: position.lng,
        format: 'json',
        zoom: 10
      },
      timeout: REQUEST_TIMEOUT_MS
    })
    .then(response => {
      const address = response.data && response.data.address;
      return address ? formatNominatimAddress(address) : mapConstants.UNKNOWN_ADDRESS;
    })
    .catch(() => mapConstants.UNKNOWN_ADDRESS);
};


LeafletMapFacade.prototype.getElevationPromise = function(latLng) {
  const position = toLatLng(latLng);

  return axios
    .get(MapProviderService.getOsmElevationUrl(), {
      params: {
        latitude: position.lat,
        longitude: position.lng
      },
      timeout: REQUEST_TIMEOUT_MS
    })
    .then(response => {
      const elevations = response.data && response.data.elevation;
      const elevation = Array.isArray(elevations) ? elevations[0] : null;
      return Number.isFinite(elevation) ? elevation : mapConstants.UNKNOWN_ELEVATION;
    })
    .catch(() => mapConstants.UNKNOWN_ELEVATION);
};


LeafletMapFacade.prototype.getCoordinatesString = function(latLng) {
  // Check the position format
  const latValue = toCoordinateValue(latLng.lat);
  const lngValue = toCoordinateValue(latLng.lng);

  // round to 6 digits after floating point
  const lat = Math.round(latValue * 1000000) / 1000000;
  const lng = Math.round(lngValue * 1000000) / 1000000;

  return `${lat} ${lng}`;
};


LeafletMapFacade.createPromise = function() {
  return Promise.resolve(new LeafletMapFacade());
};


export default LeafletMapFacade;
