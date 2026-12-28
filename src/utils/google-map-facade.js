import createGoogleBottomControls, { updateFullscreenControl } from '../components/common/maps/google-bottom-controls';
import { findNearestTrackIndex } from './track-hover';
import createZoomControl from '../components/common/maps/map-zoom-control';
import mapConstants from '../constants/map-constants';
import Util from './util';

const loadGoogleMapsApi = require('google-maps-api');
let mapsApiPromise = null;

/**
 * Loads the Google Maps JavaScript API on first use, so installations that use
 * another 2D map provider don't download it.
 * @returns {Promise<object>} - resolves with the google.maps namespace
 */
function getMapsApiPromise() {
  if (!mapsApiPromise) {
    mapsApiPromise = loadGoogleMapsApi(mapConstants.GOOGLE_MAPS_API_KEY)();
  }
  return mapsApiPromise;
}


const GoogleMapFacade = function(mapsApi) {
  this.mapsApi = mapsApi;
  this.map = null;
  this.elevator = null;
  this.geocoder = null;
  this.flightTrack = null;
  this.flightOverlays = [];
  this.xcOverlays = [];
  this.noteMarkers = [];
  this.mediaMarkers = [];
  this.pickerMarker = null;
  this.pickerMapClickListener = null;
  this.pickerLocationChangeHandler = null;
  this.pickerEnsureMarker = null;
  this.siteMarkers = {};
  this.siteInfowindows = {};
  this.infowindowOnClickFunctions = {};
  this.fullscreenListener = null;
  this.fullscreenListenerMoz = null;

  this.mapOptions = {
    center: mapConstants.CENTER.world,
    zoom: 4,
    mapTypeId: mapsApi.MapTypeId.TERRAIN,
    // map controls setting
    panControl: false,
    streetViewControl: false,
    // Replaced by the shared zoom widget so both 2D providers look the same.
    zoomControl: false,
    // Replaced by the custom bottom-center controls below.
    mapTypeControl: false,
    fullscreenControl: false,
    scaleControl: true,
    scaleControlOptions: {
      position: mapsApi.ControlPosition.RIGHT_BOTTOM
    },
    overviewMapControl: false
  };
};


GoogleMapFacade.prototype.createMap = function(htmlContainer, centerCoordinates, zoomLevel) {
  htmlContainer.classList.add('x-google-map');
  this.map = new this.mapsApi.Map(htmlContainer, this.mapOptions);
  const fullscreenTarget = this.getFullscreenTarget();

  if (centerCoordinates) {
    this.map.setCenter(centerCoordinates);
  }
  if (zoomLevel) {
    this.map.setZoom(zoomLevel);
  }
  this.map.setTilt(0); // Disable 45 degree rotation when fully zoomed in

  const zoomControl = createZoomControl({
    onZoomIn: () => this.map.setZoom(this.map.getZoom() + 1),
    onZoomOut: () => this.map.setZoom(this.map.getZoom() - 1)
  });
  this.map.controls[this.mapsApi.ControlPosition.BOTTOM_LEFT].push(zoomControl);

  const bottomControls = createGoogleBottomControls({
    mapType: this.map.getMapTypeId(),
    onMapTypeChange: mapType => this.map.setMapTypeId(mapType),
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
      this.mapsApi.event.trigger(this.map, 'resize');
    }
  };
  if (this.fullscreenListener) {
    this.mapsApi.event.removeListener(this.fullscreenListener);
  }
  if (this.fullscreenListenerMoz) {
    this.mapsApi.event.removeListener(this.fullscreenListenerMoz);
  }
  this.fullscreenListener = this.mapsApi.event.addDomListener(document, 'fullscreenchange', updateFullscreen);
  this.fullscreenListenerMoz = this.mapsApi.event.addDomListener(document, 'mozfullscreenchange', updateFullscreen);

  // Controls are positioned when the map is created; the container may get its
  // final width only after layout, so make Google re-center its controls.
  setTimeout(() => {
    if (this.map) {
      this.mapsApi.event.trigger(this.map, 'resize');
    }
  }, 0);
};


GoogleMapFacade.prototype.getFullscreenTarget = function() {
  const container = this.map && this.map.getDiv ? this.map.getDiv() : null;
  if (!container) {
    return null;
  }
  return (container.closest && container.closest('.flight-map-with-controls')) || container;
};


GoogleMapFacade.prototype.getFullscreenElement = function() {
  return document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.mozFullscreenElement ||
    null;
};


GoogleMapFacade.prototype.isFullscreenTarget = function(target) {
  return Boolean(target && this.getFullscreenElement() === target);
};


GoogleMapFacade.prototype.toggleFullscreen = function() {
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


GoogleMapFacade.prototype.createMarker = function(siteId, position, draggable = false, changeInfowindowContent = undefined) {
  this.siteMarkers[siteId] = new this.mapsApi.Marker({
    position: position,
    map: this.map,
    draggable: draggable
  });

  if (draggable) {
    this.addMarkerMoveEventListener(siteId, changeInfowindowContent);
  }
};

GoogleMapFacade.prototype.addMarkerMoveEventListener = function(siteId, changeInfowindowContent) {
  this.geocoder = new this.mapsApi.Geocoder();
  this.elevator = new this.mapsApi.ElevationService();

  this.mapsApi.event.addListener(this.siteMarkers[siteId], 'drag', () => {
    this.siteInfowindows[siteId].close();
  });
  this.mapsApi.event.addListener(this.siteMarkers[siteId], 'dragend', event => {
    this.moveMarker(event.latLng, siteId, changeInfowindowContent);
  });
  this.mapsApi.event.addListener(this.map, 'click', event => {
    this.moveMarker(event.latLng, siteId, changeInfowindowContent);
  });
};

GoogleMapFacade.prototype.moveMarker = function(latLng, siteId, changeInfowindowContent) {
  this.siteInfowindows[siteId].close();
  this.siteMarkers[siteId].setPosition(latLng);
  this.map.panTo(latLng);

  // Request position data for infowindow content update
  this
    .getPositionInfoPromise(latLng)
    .then(positionInfo => {
      changeInfowindowContent(positionInfo, this);
    });
};


GoogleMapFacade.prototype.createInfowindow = function(siteId, content, onClickFunc) {
  this.siteInfowindows[siteId] = new this.mapsApi.InfoWindow({
    content: content,
    maxWidth: mapConstants.INFOWINDOW_WIDTH
  });

  if (onClickFunc) {
    this.infowindowOnClickFunctions[siteId] = onClickFunc;
  }
};

GoogleMapFacade.prototype.setInfowindowContent = function(siteId, content) {
  this.siteInfowindows[siteId].setContent(content);
};

GoogleMapFacade.prototype.openInfowindow = function(siteId) {
  this.siteInfowindows[siteId].open(this.map, this.siteMarkers[siteId]);

  if (this.infowindowOnClickFunctions[siteId]) {
    // Add event listener to site link when current call stack finishes execution
    // and infowindow is rendered in the DOM.
    setTimeout(() => {
      document.getElementById(`site-${siteId}`).addEventListener('click', () => {
        this.infowindowOnClickFunctions[siteId]();
      });
    }, 0);
  }
};

GoogleMapFacade.prototype.closeInfowindow = function(siteId) {
  this.siteInfowindows[siteId].close();
};

GoogleMapFacade.prototype.closeAllInfowindows = function() {
  Object.keys(this.siteInfowindows).forEach(siteId => {
    this.closeInfowindow(siteId);
  });
};

GoogleMapFacade.prototype.bindMarkerAndInfowindow = function(siteId) {
  // Add marker onclick event
  this.mapsApi.event.addListener(this.siteMarkers[siteId], 'click', () => {
    this.closeAllInfowindows();
    this.openInfowindow(siteId);
  });
};

GoogleMapFacade.prototype.clearSiteMarkers = function() {
  Object.keys(this.siteMarkers).forEach(siteId => {
    const marker = this.siteMarkers[siteId];
    if (marker) {
      if (this.mapsApi.event && this.mapsApi.event.clearInstanceListeners) {
        this.mapsApi.event.clearInstanceListeners(marker);
      }
      marker.setMap(null);
    }
  });
  Object.keys(this.siteInfowindows).forEach(siteId => {
    const infowindow = this.siteInfowindows[siteId];
    if (infowindow && infowindow.close) {
      infowindow.close();
    }
  });
  this.siteMarkers = {};
  this.siteInfowindows = {};
  this.infowindowOnClickFunctions = {};
};

GoogleMapFacade.prototype.fitBounds = function(points, options = {}) {
  if (!this.map || !points || !points.length) {
    return;
  }
  const valid = points.filter(point => (
    point &&
    point.lat !== null && point.lat !== undefined &&
    point.lng !== null && point.lng !== undefined &&
    Number.isFinite(Number(point.lat)) &&
    Number.isFinite(Number(point.lng))
  ));
  if (!valid.length) {
    return;
  }
  const maxZoom = options.maxZoom || mapConstants.ZOOM_LEVEL.track;
  const padding = options.padding !== undefined ? options.padding : 30;
  const uniqueKeys = new Set(valid.map(point => `${point.lat}:${point.lng}`));
  if (uniqueKeys.size === 1) {
    this.map.setCenter({ lat: Number(valid[0].lat), lng: Number(valid[0].lng) });
    this.map.setZoom(maxZoom);
    return;
  }
  const bounds = new this.mapsApi.LatLngBounds();
  valid.forEach(point => bounds.extend({ lat: Number(point.lat), lng: Number(point.lng) }));
  this.map.fitBounds(bounds, { top: padding, right: padding, bottom: padding, left: padding });
};


GoogleMapFacade.prototype.removePickerMarker = function() {
  if (this.pickerMarker) {
    if (this.mapsApi.event && this.mapsApi.event.clearInstanceListeners) {
      this.mapsApi.event.clearInstanceListeners(this.pickerMarker);
    }
    this.pickerMarker.setMap(null);
    this.pickerMarker = null;
  }
};

GoogleMapFacade.prototype.clearLocationPicker = function() {
  this.removePickerMarker();
  if (this.pickerMapClickListener && this.mapsApi.event && this.mapsApi.event.removeListener) {
    this.mapsApi.event.removeListener(this.pickerMapClickListener);
  }
  this.pickerMapClickListener = null;
  this.pickerLocationChangeHandler = null;
  this.pickerEnsureMarker = null;
};

/**
 * Enables clicking/dragging a marker to pick coordinates.
 * @param {number|string} markerId
 * @param {{lat: number, lng: number}|null} position
 * @param {function({lat: number, lng: number})} onChange
 */
GoogleMapFacade.prototype.createLocationPicker = function(markerId, position, onChange) {
  this.clearLocationPicker();
  if (!this.map) {
    return;
  }
  this.pickerLocationChangeHandler = onChange;

  const ensureMarker = coords => {
    if (!coords || !this.map) {
      return;
    }
    if (!this.pickerMarker) {
      this.pickerMarker = new this.mapsApi.Marker({
        position: coords,
        map: this.map,
        draggable: true,
        clickable: true,
        zIndex: 30
      });
      this.mapsApi.event.addListener(this.pickerMarker, 'dragend', event => {
        if (!event || !event.latLng || !this.pickerLocationChangeHandler) {
          return;
        }
        this.pickerLocationChangeHandler({
          lat: event.latLng.lat(),
          lng: event.latLng.lng()
        });
      });
    } else {
      this.pickerMarker.setPosition(coords);
    }
  };
  this.pickerEnsureMarker = ensureMarker;

  this.pickerMapClickListener = this.mapsApi.event.addListener(this.map, 'click', event => {
    if (!event || !event.latLng) {
      return;
    }
    const coords = { lat: event.latLng.lat(), lng: event.latLng.lng() };
    ensureMarker(coords);
    if (this.pickerLocationChangeHandler) {
      this.pickerLocationChangeHandler(coords);
    }
  });

  if (position) {
    ensureMarker(position);
  }
};

GoogleMapFacade.prototype.movePickerMarker = function(position) {
  if (!this.pickerEnsureMarker) {
    return;
  }
  if (position) {
    this.pickerEnsureMarker(position);
  } else {
    this.removePickerMarker();
  }
};

GoogleMapFacade.prototype.recenterMap = function(center, zoom) {
  if (!this.map || !center) {
    return;
  }
  this.map.panTo({ lat: center.lat, lng: center.lng });
  if (zoom) {
    this.map.setZoom(zoom);
  }
};

GoogleMapFacade.prototype.destroyMap = function() {
  this.clearLocationPicker();
  if (this.fullscreenListener) {
    this.mapsApi.event.removeListener(this.fullscreenListener);
    this.fullscreenListener = null;
  }
  if (this.fullscreenListenerMoz) {
    this.mapsApi.event.removeListener(this.fullscreenListenerMoz);
    this.fullscreenListenerMoz = null;
  }
  this.clearFlightOverlays();
  this.clearXcOverlays();
  this.clearNoteMarkers();
  this.clearMediaMarkers();
  if (this.flightTrack && this.flightTrack.setMap) {
    this.flightTrack.setMap(null);
  }
  if (this.trackMarker && this.trackMarker.setMap) {
    this.trackMarker.setMap(null);
  }
  if (this.map && this.mapsApi.event && this.mapsApi.event.clearInstanceListeners) {
    this.mapsApi.event.clearInstanceListeners(this.map);
  }
  this.map = null;
  this.flightTrack = null;
  this.trackMarker = null;
  this.bottomControls = null;
  this.siteMarkers = {};
  this.siteInfowindows = {};
  this.infowindowOnClickFunctions = {};
};


GoogleMapFacade.prototype.createFlightTrack = function(flightPoints) {
  this.trackPoints = (flightPoints || []).map(({ lat, lng }) => ({ lat, lng }));
  this.flightTrack = new this.mapsApi.Polyline({
    path: flightPoints,
    geodesic: true,
    strokeColor: '#FF0000',
    strokeOpacity: 1.0,
    strokeWeight: 2,
    // Let clicks reach the map so notes can be added anywhere on the track.
    clickable: false
  });

  this.flightTrack.setMap(this.map);
  this.zoomToFlightTrack();
};

GoogleMapFacade.prototype.updateFlightTrack = function(flightPoints) {
  if (!this.flightTrack) {
    this.createFlightTrack(flightPoints);
  }

  this.trackPoints = (flightPoints || []).map(({ lat, lng }) => ({ lat, lng }));
  this.flightTrack.setPath(flightPoints);
  this.zoomToFlightTrack();
};

/**
 * Enables "hover the track" support: the callback receives the nearest track
 * point index while the cursor is within a small pixel margin, or null when it
 * leaves the track or the map.
 * @param {function} handler
 * @param {number} [marginPx]
 */
GoogleMapFacade.prototype.setTrackHoverHandler = function(handler, marginPx = 10) {
  this.trackHoverHandler = handler;
  this.trackHoverMarginPx = marginPx;

  if (this.isTrackHoverBound) {
    return;
  }
  this.isTrackHoverBound = true;

  this.mapsApi.event.addListener(this.map, 'mousemove', event => {
    this.requestTrackHover(event.latLng.lat(), event.latLng.lng());
  });
};

GoogleMapFacade.prototype.requestTrackHover = function(lat, lng) {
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

GoogleMapFacade.prototype.handleTrackHover = function(lat, lng) {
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

GoogleMapFacade.prototype.emitTrackHover = function(index) {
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
GoogleMapFacade.prototype.setTrackClickHandler = function(handler, marginPx = 10) {
  this.trackClickHandler = handler;
  this.trackClickMarginPx = marginPx;

  if (this.isTrackClickBound) {
    return;
  }
  this.isTrackClickBound = true;

  this.mapsApi.event.addListener(this.map, 'click', event => {
    this.handleTrackClick(event.latLng.lat(), event.latLng.lng());
  });
};

GoogleMapFacade.prototype.handleTrackClick = function(lat, lng) {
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


GoogleMapFacade.prototype.zoomToFlightTrack = function() {
  if (!this.flightTrack || !this.flightTrack.getPath) {
    return;
  }
  const bounds = new this.mapsApi.LatLngBounds();
  const points = this.flightTrack.getPath().getArray();
  points.forEach(point => bounds.extend(point));

  this.map.fitBounds(bounds);
};

/**
 * Pans the map to a selected track point when it is outside the current view.
 * Keeps the current zoom level so a zoomed-in view stays zoomed in.
 * @param {{lat: number, lng: number}} coords
 */
GoogleMapFacade.prototype.panToTrackPoint = function(coords) {
  if (!this.map || !coords) {
    return;
  }

  const position = new this.mapsApi.LatLng(coords.lat, coords.lng);
  const bounds = this.map.getBounds && this.map.getBounds();
  if (bounds && bounds.contains(position)) {
    return;
  }
  if (this.map.panTo) {
    this.map.panTo(position);
  }
};

GoogleMapFacade.prototype.zoomToFlightTrackRange = function(startIndex, endIndex) {
  if (!this.flightTrack || !this.flightTrack.getPath) {
    return;
  }

  const points = this.flightTrack.getPath().getArray();
  const start = Math.max(0, startIndex);
  const end = Math.min(points.length - 1, endIndex);

  if (start > end) {
    return;
  }

  const bounds = new this.mapsApi.LatLngBounds();
  for (let i = start; i <= end; i++) {
    bounds.extend(points[i]);
  }

  this.map.fitBounds(bounds);
};

GoogleMapFacade.prototype.clearFlightOverlays = function() {
  this.flightOverlays.forEach(overlay => overlay.setMap(null));
  this.flightOverlays = [];
};

GoogleMapFacade.prototype.clearXcOverlays = function() {
  this.xcOverlays.forEach(overlay => overlay.setMap(null));
  this.xcOverlays = [];
};

/**
 * Draws the selected XC profile's optimized route on top of the flight track.
 * @param {object|null} xcProfile - profile with a route array of {lat, lng, role, label}
 */
GoogleMapFacade.prototype.updateXcOverlay = function(xcProfile) {
  this.clearXcOverlays();

  if (!this.map || !xcProfile || !xcProfile.route || xcProfile.route.length < 2) {
    return;
  }

  const path = xcProfile.route.map(({ lat, lng }) => ({ lat, lng }));
  const routeOverlay = new this.mapsApi.Polyline({
    path,
    geodesic: true,
    strokeColor: '#1F95C7',
    strokeOpacity: 0.9,
    strokeWeight: 4,
    zIndex: 3,
    clickable: false
  });
  routeOverlay.setMap(this.map);
  this.xcOverlays.push(routeOverlay);

  if (xcProfile.category !== 'od') {
    const closingOverlay = new this.mapsApi.Polyline({
      path: [path[path.length - 1], path[0]],
      geodesic: true,
      strokeColor: '#1F95C7',
      strokeOpacity: 0.8,
      strokeWeight: 2,
      zIndex: 2,
      clickable: false,
      icons: [ {
        icon: {
          path: 'M 0,-1 0,1',
          strokeOpacity: 0.8,
          scale: 4
        },
        offset: '0',
        repeat: '16px'
      } ]
    });
    closingOverlay.setMap(this.map);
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

    const marker = new this.mapsApi.Marker({
      position: { lat: point.lat, lng: point.lng },
      map: this.map,
      label,
      title: point.label,
      zIndex: 4,
      clickable: false
    });
    this.xcOverlays.push(marker);
  });
};

GoogleMapFacade.prototype.updateFlightOverlays = function(trackCoords, circles, selectedThermal) {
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
    const overlay = new this.mapsApi.Polyline({
      path,
      geodesic: true,
      strokeColor: mapConstants.CIRCLE_COLORS[circle.type] || mapConstants.CIRCLE_COLORS.flat,
      strokeOpacity: isSelected ? 1 : 0.8,
      strokeWeight: isSelected ? 6 : 3,
      zIndex: isSelected ? 2 : 1,
      clickable: false
    });

    overlay.setMap(this.map);
    this.flightOverlays.push(overlay);
  });
};

GoogleMapFacade.prototype.moveTrackMarker = function(coords) {
  if (!this.trackMarker) {
    this.trackMarker = new this.mapsApi.Marker({
      position: coords,
      map: this.map,
      clickable: false
    });
  } else {
    this.trackMarker.setPosition(coords);
  }
};


GoogleMapFacade.prototype.hideTrackMarker = function() {
  if (this.trackMarker) {
    this.trackMarker.setMap(null);
    this.trackMarker = null;
  }
};


GoogleMapFacade.prototype.setNoteClickHandler = function(handler) {
  this.noteClickHandler = handler;
};

GoogleMapFacade.prototype.handleNoteMarkerClick = function(noteId) {
  this.suppressTrackClickUntil = Date.now() + 400;
  if (this.noteClickHandler) {
    this.noteClickHandler(noteId);
  }
};

/**
 * Shows small markers for anchored in-flight notes.
 * @param {Array<{id: string, lat: number, lng: number, label: string, title: string}>} notePoints
 */
GoogleMapFacade.prototype.updateNoteMarkers = function(notePoints) {
  this.clearNoteMarkers();

  if (!this.map || !notePoints || !notePoints.length) {
    return;
  }

  notePoints.forEach(point => {
    const marker = new this.mapsApi.Marker({
      position: { lat: point.lat, lng: point.lng },
      map: this.map,
      title: point.title,
      label: {
        text: String(point.label || ''),
        color: '#ffffff',
        fontSize: '11px',
        fontWeight: 'bold'
      },
      icon: {
        path: this.mapsApi.SymbolPath.CIRCLE,
        scale: 10,
        fillColor: '#E08A2E',
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 2
      },
      zIndex: 5,
      clickable: true
    });
    this.mapsApi.event.addListener(marker, 'click', event => {
      if (event && typeof event.stop === 'function') {
        event.stop();
      }
      if (event && event.domEvent && typeof event.domEvent.stopPropagation === 'function') {
        event.domEvent.stopPropagation();
      }
      this.handleNoteMarkerClick(point.id);
    });
    this.noteMarkers.push(marker);
  });
};

GoogleMapFacade.prototype.clearNoteMarkers = function() {
  this.noteMarkers.forEach(marker => {
    if (this.mapsApi.event && this.mapsApi.event.clearInstanceListeners) {
      this.mapsApi.event.clearInstanceListeners(marker);
    }
    marker.setMap(null);
  });
  this.noteMarkers = [];
};


GoogleMapFacade.prototype.setMediaClickHandler = function(handler) {
  this.mediaClickHandler = handler;
};

GoogleMapFacade.prototype.handleMediaMarkerClick = function(mediaId) {
  this.suppressTrackClickUntil = Date.now() + 400;
  if (this.mediaClickHandler) {
    this.mediaClickHandler(mediaId);
  }
};

/**
 * Shows markers for media items with GPS coordinates.
 * @param {Array<{id: number, lat: number, lng: number, type: string, title: string}>} mediaPoints
 */
GoogleMapFacade.prototype.updateMediaMarkers = function(mediaPoints) {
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

    let icon = iconUrl;
    if (this.mapsApi.Size && this.mapsApi.Point) {
      icon = {
        url: iconUrl,
        scaledSize: new this.mapsApi.Size(30, 30),
        anchor: new this.mapsApi.Point(15, 15)
      };
    }

    const marker = new this.mapsApi.Marker({
      position: { lat: point.lat, lng: point.lng },
      map: this.map,
      title: point.title || 'Media',
      icon,
      zIndex: 6,
      clickable: true
    });
    this.mapsApi.event.addListener(marker, 'click', event => {
      if (event && typeof event.stop === 'function') {
        event.stop();
      }
      if (event && event.domEvent && typeof event.domEvent.stopPropagation === 'function') {
        event.domEvent.stopPropagation();
      }
      this.handleMediaMarkerClick(point.id);
    });
    this.mediaMarkers.push(marker);
  });
};

GoogleMapFacade.prototype.clearMediaMarkers = function() {
  this.mediaMarkers.forEach(marker => {
    if (this.mapsApi.event && this.mapsApi.event.clearInstanceListeners) {
      this.mapsApi.event.clearInstanceListeners(marker);
    }
    marker.setMap(null);
  });
  this.mediaMarkers = [];
};


GoogleMapFacade.prototype.addSearchBarControl = function(siteId, changeInfowindowContent) {
  // Create control element
  const searchControl = document.createElement('div');
  this.createSearchControl(searchControl, siteId, changeInfowindowContent);
  // Add element to google map controls
  this.map.controls[this.mapsApi.ControlPosition.TOP_CENTER].push(searchControl);
};

GoogleMapFacade.prototype.createSearchControl = function(containerDiv, siteId, changeInfowindowContent) {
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
  this.mapsApi.event.addDomListener(searchButton, 'click', () => {
    this.searchAddress(siteId, changeInfowindowContent);
  });
  // Trigger search event if Enter key is pressed on search bar
  this.mapsApi.event.addDomListener(searchBar, 'keypress', event => {
    // event.keyCode will be deprecated, event.key === 'Enter' still isn't supported by all browsers
    if (event.keyCode === 13 || event.key === 'Enter') {
      event.preventDefault();
      this.searchAddress(siteId, changeInfowindowContent);
    }
  });
};

GoogleMapFacade.prototype.searchAddress = function(siteId, changeInfowindowContent) {
  const address = document.getElementById('search-bar').value;

  this.geocoder.geocode({ 'address': address }, (results, status) => {
    if (status == this.mapsApi.GeocoderStatus.OK) { // eslint-disable-line eqeqeq
      const position = results[0].geometry.location;
      this.moveMarker(position, siteId, changeInfowindowContent);
    } else if (process.env.NODE_ENV === 'development') {
      console.log(`Geocode was not successful for the following reason: ${status}`); // eslint-disable-line no-console
    }
  });
};


GoogleMapFacade.prototype.getPositionInfoPromise = function(latLng) {
  return Promise
    .all([
      this.getAddressPromise(latLng),
      this.getElevationPromise(latLng)
    ])
    .then(positionInfoElements => {
      return {
        address: this.formatGeocoderAddress(positionInfoElements[0]),
        elevation: positionInfoElements[1],
        coordinates: this.getCoordinatesString(latLng)
      };
    });
};


GoogleMapFacade.prototype.getAddressPromise = function(latLng) {
  // Create a LocationAddressRequest object
  const positionalRequest = {
    'location': latLng
  };

  return new Promise(resolve => {
    // Initiate the location request
    this.geocoder.geocode(positionalRequest, (results, status) => {
      if (status == this.mapsApi.GeocoderStatus.OK) { // eslint-disable-line eqeqeq
        // Retrieve the second result (less detailed compare to the first one)
        if (results[1]) {
          resolve(results[1].address_components);
          return;
        }
      }
      resolve(mapConstants.UNKNOWN_ADDRESS);
    });
  });
};

GoogleMapFacade.prototype.getElevationPromise = function(latLng) {
  // Create a LocationElevationRequest object using the array's one value
  const positionalRequest = {
    'locations': [ latLng ]
  };

  return new Promise(resolve => {
    // Initiate the location request
    this.elevator.getElevationForLocations(positionalRequest, (results, status) => {
      if (status == this.mapsApi.ElevationStatus.OK) { // eslint-disable-line eqeqeq
        // Retrieve the first result
        if (results[0] && Util.isNumber(results[0].elevation)) {
          resolve(results[0].elevation);
          return;
        }
      }
      resolve(mapConstants.UNKNOWN_ELEVATION);
    });
  });
};


GoogleMapFacade.prototype.getCoordinatesString = function(latLng) {
  let lat;
  let lng;

  // Check the position format
  if (latLng.lat instanceof Function &&
    latLng.lng instanceof Function
  ) {
    // format returned by map onclick event
    lat = latLng.lat();
    lng = latLng.lng();
  } else {
    // simple format { lat: 34.4545454, lng: -120.564523 }
    lat = latLng.lat;
    lng = latLng.lng;
  }

  // round to 6 digits after floating point
  lat = Math.round(lat * 1000000) / 1000000;
  lng = Math.round(lng * 1000000) / 1000000;

  return `${lat} ${lng}`;
};

// Examples of formated address:
//         "Fraser Valey, BC, Canada"
//         "Scagit Country, WA, United States"

// Example of geocoderResult:
// [
//     {
//         "long_name" : "Upper Sumas Mountain Road",
//         "short_name" : "Upper Sumas Mountain Rd",
//         "types" : [ "route" ]
//     },
//     {
//         "long_name" : "Abbotsford",
//         "short_name" : "Abbotsford",
//         "types" : [ "locality", "political" ]
//     }
// ]
GoogleMapFacade.prototype.formatGeocoderAddress = function(geocoderResult) {
  const addressList = [];
  const addressElements = [
    { // e.g. region
      googleKey: 'administrative_area_level_2', // maybe change it to 'locality'
      valueType: 'long_name'
    },
    { // e.g. state, province
      googleKey: 'administrative_area_level_1',
      valueType: 'short_name'
    },
    {
      googleKey: 'country',
      valueType: 'long_name'
    }
  ];

  // Pull needed values from geocoder result
  for (let i = 0; i < addressElements.length; i++) {
    for (let j = 0; j < geocoderResult.length; j++) {
      if (geocoderResult[j].types.indexOf(addressElements[i].googleKey) !== -1) {
        addressList.push(geocoderResult[j][addressElements[i].valueType]);
        break;
      }
    }
  }

  return addressList.join(', ');
};


GoogleMapFacade.createPromise = function() {
  return getMapsApiPromise().then(mapsApi => new GoogleMapFacade(mapsApi));
};


export default GoogleMapFacade;
