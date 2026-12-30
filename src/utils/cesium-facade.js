import ColorScale from './color-scale';
import MapProviderService from '../services/map-provider-service';
import { createTerrariumTerrainProvider } from './terrarium-terrain-provider';


const CESIUM_BASE_PATH = `/static/cesium/${require('cesium/package.json').version}/`;
const DEFAULT_TRACK_COLOR = '#2aa7ff';
const ARROW_COLOR = '#e11d2e';
const ARROW_ICON_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">',
  '<path d="M32 3 L55 59 L32 46 L9 59 Z" fill="#e11d2e" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>',
  '</svg>'
].join('');
const ARROW_ICON = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(ARROW_ICON_SVG);
const COLOR_BUCKETS = 64;
const MIN_COLOR_RUN_LENGTH = 3;
const HEADING_LOOKAHEAD_POINTS = 5;
// Cesium ion assets: 2 = Bing Maps Aerial, 3 = Bing Maps Aerial with Labels.
const ION_IMAGERY_AERIAL_ASSET_ID = 2;
const ION_IMAGERY_AERIAL_LABELS_ASSET_ID = 3;
const ESRI_WORLD_TOPO_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}';
const ESRI_WORLD_HILLSHADE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}';
const ESRI_WORLD_IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_WORLD_REFERENCE_OVERLAY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Reference_Overlay/MapServer/tile/{z}/{y}/{x}';
const ESRI_TOPO_CREDIT = 'Tiles © Esri — National Geographic, HERE, Garmin, FAO, NOAA, USGS';
const ESRI_HILLSHADE_CREDIT = 'Tiles © Esri — World Hillshade';
const ESRI_IMAGERY_CREDIT = 'Imagery © Esri, Maxar, Earthstar Geographics';
const ESRI_REFERENCE_CREDIT = 'Tiles © Esri — Reference overlay';
const MAP_STYLES = ['topo', 'satellite'];
const DEFAULT_MAP_STYLE = 'topo';
const DEFAULT_FIT_HEADING = 0;
const DEFAULT_FIT_PITCH = -Math.PI / 4;
const MIN_FIT_PITCH = -Math.PI * 0.49;
const MAX_FIT_PITCH = -Math.PI * 0.08;
const FOLLOW_DISTANCE = 300;
const FOLLOW_HEIGHT = 100;
const FPV_MAX_FORWARD_OFFSET = 500;
// Turn banking: a coordinated turn has tan(bank) = v * turnRate / g.
const GRAVITY = 9.81;
const EARTH_RADIUS = 6371000;
const FPV_TURN_WINDOW_SECONDS = 3;
const FPV_MAX_BANK = 45 * Math.PI / 180;
const FPV_MIN_BANK_SPEED = 2;
// Exaggerate the flight-path pitch a little so climbs and sink are noticeable.
const FPV_PITCH_STRETCH = 1.5;
const FPV_MAX_CLIMB_PITCH = 45 * Math.PI / 180;
const FPV_MAX_SINK_PITCH = 60 * Math.PI / 180;
const FPV_BANK_SIGN = 1;
// Anchor the rendered 3D track to the terrain at takeoff and landing, where
// the real altitude is known, and skew the pressure-altitude datum linearly
// between them. This keeps the smooth pressure profile without its offset.
const TRACK_ANCHOR_CLEARANCE = 2;
const TRACK_MAX_DATUM_CORRECTION = 250;
// Small residual floor for points that still dip into the terrain after the
// skew (for example when the terrain profile is coarse).
const TRACK_FLOOR_CLEARANCE = 2;
const TRACK_MAX_FLOOR_LIFT = 60;

let loadPromise = null;


function supportsWebgl() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch (e) {
    return false;
  }
}


function loadCesium() {
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('CesiumJS can only be loaded in a browser.'));
      return;
    }

    if (window.Cesium) {
      resolve(window.Cesium);
      return;
    }

    if (!supportsWebgl()) {
      reject(new Error('WebGL is not supported by this browser.'));
      return;
    }

    window.CESIUM_BASE_URL = CESIUM_BASE_PATH;

    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = CESIUM_BASE_PATH + 'Widgets/widgets.css';
    document.head.appendChild(style);

    const script = document.createElement('script');
    script.src = CESIUM_BASE_PATH + 'Cesium.js';
    script.async = true;
    script.onload = () => {
      if (window.Cesium) {
        resolve(window.Cesium);
      } else {
        reject(new Error('CesiumJS failed to initialize.'));
      }
    };
    script.onerror = () => reject(new Error('Unable to load CesiumJS.'));
    document.head.appendChild(script);
  });

  return loadPromise;
}


/**
 * Thin wrapper around a CesiumJS viewer for flight track replay.
 * All Cesium API usage lives in this class so the rest of the app
 * can be tested without WebGL.
 */
export class CesiumMap {
  constructor(Cesium) {
    this.Cesium = Cesium;
    this.viewer = null;
    this.positions = [];
    this.points = [];
    this.times = [];
    this.trackRuns = [];
    this.isDrawing = false;
    this.progressIndex = -1;
    this.clockStartTime = null;
    this.tickListener = null;
    this.onResetView = null;
    this.glider = null;
    this.arrowShaft = null;
    this.arrowHead = null;
    this.arrowBillboard = null;
    this.arrowCenter = null;
    this.arrowBillboardRotation = 0;
    this.ionToken = null;
    this.mapStyle = DEFAULT_MAP_STYLE;
    this.baseImageryLayer = null;
    this.labelImageryLayer = null;
    this.showMapLabels = true;
    this.imageryRequestId = 0;
    this.trackBoundingSphere = null;
    this.trackRadius = 0;
    this.trackRange = null;
    this.showFullTrack = false;
    this.fpvEnabled = false;
    this.pendingFpvEnable = false;
    this.fpvFreeLook = false;
    this.fpvManualHeading = 0;
    this.fpvManualPitch = 0;
    this.fpvDefaultNear = null;
    this.fpvForwardOffset = 0;
    this.followEnabled = false;
    this.courseHeadings = [];
    this.coursePitches = [];
    this.courseBanks = [];
    this.smoothedHeading = 0;
    this.smoothedPitch = 0;
    this.smoothedRoll = 0;
    this.lastCameraAngleUpdate = 0;
    this.lastRollUpdate = 0;
    this.fpvDragging = false;
    this.fpvLastX = 0;
    this.fpvLastY = 0;
    this.fpvPointerId = null;
    this.fpvCanvas = null;
    this.mapContainer = null;
    this.mapRoot = null;
    this.focusObserver = null;
    this.hasAutoFocused = false;
    this.resizeObserver = null;
    this.viewListener = null;
    this.lastViewInfoUpdate = 0;
    this.positionProperty = null;
    this.trackData = null;
    this.meshRefreshTimer = null;
    this.notePoints = [];
    this.areNotePointsVisible = true;
    this.noteEntities = [];
    this.noteEntityIds = {};
    this.noteClickHandler = null;
    this.noteClickHandlerObject = null;
    this.mediaPoints = [];
    this.areMediaPointsVisible = true;
    this.mediaEntities = [];
    this.mediaEntityIds = {};
    this.mediaClickHandler = null;

    this.handleFpvPointerDown = this.handleFpvPointerDown.bind(this);
    this.handleNotePick = this.handleNotePick.bind(this);
    this.handleFpvPointerMove = this.handleFpvPointerMove.bind(this);
    this.handleFpvPointerUp = this.handleFpvPointerUp.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleMapPointerDown = this.handleMapPointerDown.bind(this);
  }

  /**
   * Creates a viewer inside the given container.
   * @param {HTMLElement} container
   * @param {{ onTick?: function }} [options]
   */
  create(container, options = {}) {
    const Cesium = this.Cesium;
    const ionToken = MapProviderService.getCesiumIonToken();

    if (ionToken) {
      Cesium.Ion.defaultAccessToken = ionToken;
    }

    this.viewer = new Cesium.Viewer(container, {
      animation: false,
      baseLayer: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      navigationHelpButton: false,
      sceneModePicker: false,
      selectionIndicator: false,
      timeline: false,
      shouldAnimate: false,
      requestRenderMode: false
    });

    this.viewer.scene.globe.enableLighting = false;

    this.viewer.clock.clockRange = Cesium.ClockRange.CLAMPED;
    this.viewer.clock.clockStep = Cesium.ClockStep.SYSTEM_CLOCK_MULTIPLIER;
    this.viewer.clock.shouldAnimate = false;

    this.ionToken = ionToken;
    this.mapStyle = options.mapStyle || DEFAULT_MAP_STYLE;
    this.showMapLabels = options.showLabels !== false;
    this.setUpImagery(ionToken);

    this.polylineCollection = this.viewer.scene.primitives.add(new Cesium.PolylineCollection());

    if (options.onTick) {
      this.tickListener = options.onTick;
    }
    this.viewListener = options.onViewChange || null;
    this.viewer.clock.onTick.addEventListener(clock => this.handleTick(clock));

    // Fullscreen and other layout changes need an explicit viewer resize.
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    }

    this.mapContainer = container;
    this.mapContainer.setAttribute(
      'aria-label',
      'Flight map. Use arrow keys to look around.'
    );
    this.mapContainer.title =
      'Keyboard: arrows look around, +/- move, PageUp/PageDown up/down, ' +
      'R reset, Home restart, Space play/pause';
    this.mapContainer.addEventListener('pointerdown', this.handleMapPointerDown);

    this.mapRoot = container.parentElement;
    if (this.mapRoot) {
      this.mapRoot.tabIndex = 0;
      this.mapRoot.addEventListener('keydown', this.handleKeyDown);

      if (typeof IntersectionObserver !== 'undefined') {
        this.focusObserver = new IntersectionObserver(entries => {
          if (this.hasAutoFocused) {
            return;
          }
          if (entries.some(entry => entry.isIntersecting)) {
            this.hasAutoFocused = true;
            this.focusMapRoot();
            this.focusObserver.disconnect();
            this.focusObserver = null;
          }
        }, { threshold: 0.35 });
        this.focusObserver.observe(this.mapRoot);
      } else {
        this.focusMapRoot();
      }
    }

    this.fpvCanvas = this.viewer.canvas;
    if (this.fpvCanvas) {
      this.fpvCanvas.addEventListener('pointerdown', this.handleFpvPointerDown);
      this.fpvCanvas.addEventListener('pointermove', this.handleFpvPointerMove, { passive: false });
      this.fpvCanvas.addEventListener('pointerup', this.handleFpvPointerUp);
      this.fpvCanvas.addEventListener('pointercancel', this.handleFpvPointerUp);
    }

    if (Cesium.ScreenSpaceEventHandler && Cesium.ScreenSpaceEventType) {
      this.noteClickHandlerObject = new Cesium.ScreenSpaceEventHandler(this.viewer.scene.canvas);
      this.noteClickHandlerObject.setInputAction(movement => {
        this.handleNotePick(movement.position);
      }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    }
  }

  /**
   * Registers the callback for clicking a 3D note marker.
   * @param {function} handler
   */
  setNoteClickHandler(handler) {
    this.noteClickHandler = handler;
  }

  handleNotePick(windowPosition) {
    if (!this.viewer || this.viewer.isDestroyed() || !this.noteClickHandler) {
      return;
    }
    const picked = this.viewer.scene.pick(windowPosition);
    if (!picked || !picked.id) {
      return;
    }
    const entityId = typeof picked.id === 'string' ? picked.id : picked.id.id;
    const noteId = this.noteEntityIds[entityId];
    if (noteId) {
      this.noteClickHandler(noteId);
      return;
    }
    const mediaId = this.mediaEntityIds[entityId];
    if (mediaId !== undefined && this.mediaClickHandler) {
      this.mediaClickHandler(mediaId);
    }
  }

  /**
   * Registers the callback for clicking a 3D media marker.
   * @param {function} handler
   */
  setMediaClickHandler(handler) {
    this.mediaClickHandler = handler;
  }

  /**
   * Shows or hides media markers at their GPS coordinates.
   * @param {Array<{id: number, lat: number, lng: number, type: string, title: string}>} mediaPoints
   * @param {boolean} areVisible
   */
  setMedia(mediaPoints, areVisible) {
    this.mediaPoints = Array.isArray(mediaPoints) ? mediaPoints : [];
    this.areMediaPointsVisible = areVisible !== false;
    this.renderMediaEntities();
  }

  clearMediaEntities() {
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.mediaEntities.forEach(entity => this.viewer.entities.remove(entity));
    }
    this.mediaEntities = [];
    this.mediaEntityIds = {};
  }

  renderMediaEntities() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    this.clearMediaEntities();
    if (!this.areMediaPointsVisible || !this.mediaPoints.length) {
      return;
    }

    const Cesium = this.Cesium;
    this.mediaPoints.forEach(point => {
      if (typeof point.lat !== 'number' || typeof point.lng !== 'number') {
        return;
      }
      let icon = '/static/icons/media-file-marker.svg';
      if (point.type === 'photo') {
        icon = '/static/icons/media-photo-marker.svg';
      } else if (point.type === 'video') {
        icon = '/static/icons/media-video-marker.svg';
      }
      const entityId = `flight-media-${point.id}`;
      const entity = this.viewer.entities.add({
        id: entityId,
        position: Cesium.Cartesian3.fromDegrees(point.lng, point.lat),
        billboard: {
          image: icon,
          width: 30,
          height: 30,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY
        }
      });
      this.mediaEntities.push(entity);
      this.mediaEntityIds[entityId] = point.id;
    });
  }

  /**
   * Shows or hides numbered note markers at their track points.
   * @param {Array<{id: string, pointIndex: number, lat: number, lng: number, label: string, title: string}>} notePoints
   * @param {boolean} areVisible
   */
  setNotes(notePoints, areVisible) {
    this.notePoints = Array.isArray(notePoints) ? notePoints : [];
    this.areNotePointsVisible = areVisible !== false;
    this.renderNoteEntities();
  }

  clearNoteEntities() {
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.noteEntities.forEach(entity => this.viewer.entities.remove(entity));
    }
    this.noteEntities = [];
    this.noteEntityIds = {};
  }

  renderNoteEntities() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    this.clearNoteEntities();
    if (!this.areNotePointsVisible || !this.notePoints.length) {
      return;
    }

    const Cesium = this.Cesium;
    this.notePoints.forEach(point => {
      let position = null;
      if (point.pointIndex !== null && point.pointIndex !== undefined &&
        this.positions[point.pointIndex]
      ) {
        const cartographic = Cesium.Cartographic.fromCartesian(this.positions[point.pointIndex]);
        position = Cesium.Cartesian3.fromRadians(
          cartographic.longitude,
          cartographic.latitude,
          cartographic.height + 25
        );
      } else if (typeof point.lat === 'number' && typeof point.lng === 'number') {
        position = Cesium.Cartesian3.fromDegrees(point.lng, point.lat, 50);
      }
      if (!position) {
        return;
      }

      const entityId = `flight-note-${point.id}`;
      const entity = this.viewer.entities.add({
        id: entityId,
        position,
        point: {
          pixelSize: 20,
          color: Cesium.Color.fromCssColorString('#E08A2E'),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY
        },
        label: {
          text: String(point.label || ''),
          font: 'bold 11px sans-serif',
          fillColor: Cesium.Color.WHITE,
          style: Cesium.LabelStyle.FILL,
          verticalOrigin: Cesium.VerticalOrigin.CENTER,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY
        }
      });
      this.noteEntities.push(entity);
      this.noteEntityIds[entityId] = point.id;
    });
  }

  setUpImagery(ionToken) {
    this.ionToken = ionToken;
    this.setMapStyle(this.mapStyle);
    this.setUpTerrain(ionToken);
  }

  /**
   * Replaces the base imagery layer with the requested style.
   * Topo uses Esri World Topographic Map; satellite uses Cesium ion imagery
   * when a token is configured, otherwise Esri World Imagery.
   * @param {'topo'|'satellite'} style
   */
  setMapStyle(style) {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    const Cesium = this.Cesium;
    const layers = this.viewer.imageryLayers;
    const nextStyle = MAP_STYLES.includes(style) ? style : DEFAULT_MAP_STYLE;
    const requestId = ++this.imageryRequestId;

    this.mapStyle = nextStyle;

    if (this.baseImageryLayer) {
      layers.remove(this.baseImageryLayer, true);
      this.baseImageryLayer = null;
    }
    if (this.labelImageryLayer) {
      layers.remove(this.labelImageryLayer, true);
      this.labelImageryLayer = null;
    }

    const addLayer = (provider, isLabelLayer = false) => {
      if (!provider || requestId !== this.imageryRequestId ||
        !this.viewer || this.viewer.isDestroyed()
      ) {
        return;
      }
      const layer = layers.addImageryProvider(provider);
      if (isLabelLayer) {
        this.labelImageryLayer = layer;
      } else {
        this.baseImageryLayer = layer;
      }
    };

    const addEsriLayer = (url, credit, isLabelLayer = false) => {
      addLayer(new Cesium.UrlTemplateImageryProvider({
        url,
        maximumLevel: 19,
        credit: new Cesium.Credit(credit)
      }), isLabelLayer);
    };

    const addEsriSatellite = () => {
      addEsriLayer(ESRI_WORLD_IMAGERY_URL, ESRI_IMAGERY_CREDIT);
      if (this.showMapLabels) {
        addEsriLayer(ESRI_WORLD_REFERENCE_OVERLAY_URL, ESRI_REFERENCE_CREDIT, true);
      }
    };

    if (nextStyle === 'satellite') {
      if (this.ionToken) {
        const assetId = this.showMapLabels
          ? ION_IMAGERY_AERIAL_LABELS_ASSET_ID
          : ION_IMAGERY_AERIAL_ASSET_ID;
        // IonImageryProvider.fromAssetId is async in current Cesium versions.
        Cesium.IonImageryProvider.fromAssetId(assetId)
          .then(provider => addLayer(provider))
          .catch(addEsriSatellite);
      } else {
        addEsriSatellite();
      }
      return;
    }

    if (this.showMapLabels) {
      addEsriLayer(ESRI_WORLD_TOPO_URL, ESRI_TOPO_CREDIT);
    } else {
      addEsriLayer(ESRI_WORLD_HILLSHADE_URL, ESRI_HILLSHADE_CREDIT);
    }
  }

  /**
   * Switches place/road labels on or off for the active map style.
   * @param {boolean} showLabels
   */
  setMapLabels(showLabels) {
    const next = showLabels !== false;
    if (this.showMapLabels === next) {
      return;
    }
    this.showMapLabels = next;
    this.setMapStyle(this.mapStyle);
  }

  /**
   * Recalculates the viewer size, e.g. after entering fullscreen.
   */
  resize() {
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.resize();
    }
  }

  /**
   * Uses Cesium World Terrain with an ion token, otherwise token-free
   * Terrarium terrain tiles. Keeping the flat ellipsoid is the last fallback.
   * @param {string|null} ionToken
   */
  setUpTerrain(ionToken) {
    const Cesium = this.Cesium;

    if (ionToken) {
      Cesium.createWorldTerrainAsync()
        .then(terrainProvider => {
          if (this.viewer && !this.viewer.isDestroyed()) {
            this.viewer.terrainProvider = terrainProvider;
          }
        })
        .catch(() => { /* keep the default ellipsoid terrain */ });
      return;
    }

    const terrainUrl = MapProviderService.getCesiumTerrainUrl();
    if (!terrainUrl) {
      return;
    }

    try {
      this.viewer.terrainProvider = createTerrariumTerrainProvider(Cesium, { url: terrainUrl });
    } catch (e) { /* keep the default ellipsoid terrain */ }
  }

  /**
   * Builds track positions with a takeoff/landing-anchored datum correction.
   * @param {Array<object>} points
   * @param {Array<number|null>} [profileTerrain] - terrain height per point from the stored profile
   * @param {Array<number|null>} [meshTerrain] - terrain height per point from the rendered mesh
   * @returns {Array<object>} Cesium Cartesian3 positions
   */
  createTrackPositions(points, profileTerrain, meshTerrain) {
    const Cesium = this.Cesium;
    const hasProfile = Array.isArray(profileTerrain);
    const hasMesh = Array.isArray(meshTerrain);
    const terrainAt = index => {
      const mesh = hasMesh ? meshTerrain[index] : null;
      if (Number.isFinite(mesh)) {
        return mesh;
      }
      return hasProfile ? profileTerrain[index] : null;
    };
    const first = points[0];
    const last = points[points.length - 1];
    const duration = last.airtimeInSeconds - first.airtimeInSeconds;

    const startCorrection = this.getDatumCorrection(first.altitude, terrainAt(0));
    const endCorrection = this.getDatumCorrection(
      last.altitude,
      terrainAt(points.length - 1)
    );

    // If only one end has terrain data, use its correction for the whole track.
    const corrStart = startCorrection === null ? (endCorrection || 0) : startCorrection;
    const corrEnd = endCorrection === null ? (startCorrection || 0) : endCorrection;

    return points.map((point, index) => {
      const ratio = duration > 0
        ? Math.max(0, Math.min(1, (point.airtimeInSeconds - first.airtimeInSeconds) / duration))
        : 0;
      let altitude = point.altitude + corrStart + (corrEnd - corrStart) * ratio;
      const terrain = terrainAt(index);

      if (Number.isFinite(terrain) && Number.isFinite(altitude)) {
        const floor = terrain + TRACK_FLOOR_CLEARANCE;
        if (altitude < floor && floor - altitude <= TRACK_MAX_FLOOR_LIFT) {
          altitude = floor;
        }
      }

      return Cesium.Cartesian3.fromDegrees(point.lng, point.lat, altitude);
    });
  }

  /**
   * Samples the currently rendered terrain mesh under every track point.
   * Points outside the loaded tiles have no height and fall back to the profile.
   * @param {Array<object>} points
   * @returns {Array<number|null>}
   */
  getMeshElevations(points) {
    const Cesium = this.Cesium;
    const globe = this.viewer && this.viewer.scene.globe;

    if (!globe) {
      return points.map(() => null);
    }

    return points.map(point => {
      const height = globe.getHeight(Cesium.Cartographic.fromDegrees(point.lng, point.lat));
      return Number.isFinite(height) ? height : null;
    });
  }

  /**
   * Returns the vertical shift that puts a track point on the ground, clamped
   * so implausible data can't distort the flight.
   * @param {number} altitude
   * @param {number|null} terrain
   * @returns {number|null}
   */
  getDatumCorrection(altitude, terrain) {
    if (!Number.isFinite(altitude) || !Number.isFinite(terrain)) {
      return null;
    }

    const correction = terrain + TRACK_ANCHOR_CLEARANCE - altitude;
    return Math.max(
      -TRACK_MAX_DATUM_CORRECTION,
      Math.min(TRACK_MAX_DATUM_CORRECTION, correction)
    );
  }

  /**
   * Replaces the displayed track and, when points have airtime, the replay timeline.
   * @param {Array<{lat: number, lng: number, altitude: number, airtimeInSeconds: number}>} points
   * @param {{values: number[], stops: Array<{value: number, color: string}>}} [colorData]
   * @param {Array<number|null>} [terrainElevations] - real terrain height per point, in meters
   */
  setTrack(points, colorData, terrainElevations) {
    const Cesium = this.Cesium;
    if (!this.viewer || this.viewer.isDestroyed() || !points || !points.length) {
      return;
    }

    this.clearTrack();

    this.points = points;
    this.trackData = { points, colorData, profileTerrain: terrainElevations };
    this.positions = this.createTrackPositions(
      points,
      terrainElevations,
      this.getMeshElevations(points)
    );
    this.times = points.map(point => point.airtimeInSeconds);
    this.trackBoundingSphere = Cesium.BoundingSphere.fromPoints(this.positions);
    this.trackRadius = this.trackBoundingSphere.radius;
    this.trackRange = null;

    this.trackRuns = this.createTrackRuns(this.positions, colorData);
    this.isDrawing = false;
    this.progressIndex = -1;
    this.setUpClock(points);
    this.computeCourse();
    this.glider = this.createArrow(points);
    this.updateArrow(0);
    this.applyTrackProgress(this.getTrackProgressIndex());

    this.fitTrack({ preserveDirection: false });
    this.startMeshRefresh();
  }

  /**
   * Polls until the terrain under the track ends is loaded, then re-anchors
   * the track against the rendered mesh instead of the stored profile.
   */
  startMeshRefresh() {
    this.stopMeshRefresh();
    if (!this.trackData || !this.trackData.points.length) {
      return;
    }

    const Cesium = this.Cesium;
    const points = this.trackData.points;
    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    let attempts = 0;

    this.meshRefreshTimer = setInterval(() => {
      attempts++;
      const globe = this.viewer && !this.viewer.isDestroyed() && this.viewer.scene.globe;

      if (!globe) {
        this.stopMeshRefresh();
        return;
      }

      const startHeight = globe.getHeight(Cesium.Cartographic.fromDegrees(
        firstPoint.lng,
        firstPoint.lat
      ));
      const endHeight = globe.getHeight(Cesium.Cartographic.fromDegrees(
        lastPoint.lng,
        lastPoint.lat
      ));
      const ready = globe.tilesLoaded &&
        Number.isFinite(startHeight) &&
        Number.isFinite(endHeight);

      if (ready || attempts >= 40) {
        this.refreshTrackPositions();
        this.stopMeshRefresh();
      }
    }, 500);
  }

  stopMeshRefresh() {
    if (this.meshRefreshTimer) {
      clearInterval(this.meshRefreshTimer);
      this.meshRefreshTimer = null;
    }
  }

  /**
   * Rebuilds the track positions against the current terrain mesh so the
   * takeoff and landing sit on the ground that is actually rendered.
   */
  refreshTrackPositions() {
    if (!this.viewer || this.viewer.isDestroyed() || !this.trackData ||
      !this.positions.length
    ) {
      return;
    }

    const Cesium = this.Cesium;
    const { points, profileTerrain } = this.trackData;
    const positions = this.createTrackPositions(
      points,
      profileTerrain,
      this.getMeshElevations(points)
    );
    this.positions = positions;
    this.trackBoundingSphere = Cesium.BoundingSphere.fromPoints(positions);
    this.trackRadius = this.trackBoundingSphere.radius;

    this.trackRuns.forEach(run => {
      run.positions = positions.slice(run.from, run.to + 1);
      run.renderedCount = -1;
    });

    const elapsedIndex = this.findPointIndex(this.getElapsedSeconds());
    const progressIndex = this.getTrackProgressIndex(elapsedIndex);
    this.progressIndex = -1;
    this.applyTrackProgress(progressIndex);

    this.rebuildPositionProperty();
    this.computeCourse();
    this.updateArrow(elapsedIndex);
    this.renderNoteEntities();
  }

  /**
   * Replaces the stored profile terrain used to anchor the track and rebuilds
   * the positions without resetting the replay clock.
   * @param {Array<number|null>|null} terrainElevations - real terrain height per point, in meters
   */
  setTerrainElevations(terrainElevations) {
    if (!this.trackData || !this.trackData.points.length) {
      return;
    }

    this.trackData.profileTerrain = terrainElevations;
    this.refreshTrackPositions();
  }

  /**
   * Re-samples the arrow position property after the track positions changed.
   */
  rebuildPositionProperty() {
    const Cesium = this.Cesium;
    const property = new Cesium.SampledPositionProperty();

    this.points.forEach((point, index) => {
      const time = Cesium.JulianDate.addSeconds(
        this.clockStartTime,
        point.airtimeInSeconds,
        new Cesium.JulianDate()
      );
      property.addSample(time, this.positions[index]);
    });

    this.positionProperty = property;
  }

  clearTrack() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    this.stopMeshRefresh();
    this.trackData = null;
    this.polylineCollection.removeAll();
    this.trackRuns = [];
    this.isDrawing = false;
    this.progressIndex = -1;
    if (this.glider) {
      this.viewer.entities.remove(this.glider);
      this.glider = null;
    }
    if (this.arrowHead) {
      this.viewer.entities.remove(this.arrowHead);
      this.arrowHead = null;
    }
    if (this.arrowBillboard) {
      this.viewer.entities.remove(this.arrowBillboard);
      this.arrowBillboard = null;
    }
    this.arrowShaft = null;
    this.arrowCenter = null;
  }

  /**
   * Cesium polyline collections do not support per-vertex colors,
   * so consecutive points are grouped into quantized color runs.
   * Runs keep their full positions so playback can reveal them progressively.
   * @param {Cartesian3[]} positions
   * @param {{values: number[], stops: Array<{value: number, color: string}>}} [colorData]
   * @returns {Array<{from: number, to: number, positions: Cartesian3[], polyline: Polyline, renderedCount: number}>}
   */
  createTrackRuns(positions, colorData) {
    const Cesium = this.Cesium;

    if (!colorData || !colorData.values || colorData.values.length !== positions.length) {
      const polyline = this.polylineCollection.add({
        positions,
        width: 5,
        material: Cesium.Material.fromType('Color', {
          color: Cesium.Color.fromCssColorString(DEFAULT_TRACK_COLOR)
        })
      });
      return [ {
        from: 0,
        to: positions.length - 1,
        positions,
        polyline,
        renderedCount: positions.length
      } ];
    }

    const stops = colorData.stops;
    const min = stops[0].value;
    const max = stops[stops.length - 1].value;
    const range = (max - min) || 1;
    const getBucket = value => Math.max(0, Math.min(
      COLOR_BUCKETS - 1,
      Math.floor(((value - min) / range) * COLOR_BUCKETS)
    ));

    const runs = [];
    let runStart = 0;
    let currentBucket = getBucket(colorData.values[0]);
    for (let index = 1; index < positions.length; index++) {
      const bucket = getBucket(colorData.values[index]);
      if (bucket !== currentBucket) {
        runs.push({ from: runStart, to: index, bucket: currentBucket });
        runStart = index - 1;
        currentBucket = bucket;
      }
    }
    runs.push({ from: runStart, to: positions.length - 1, bucket: currentBucket });

    // Very short runs create a lot of draw calls without adding visible detail,
    // so they are absorbed by the previous run.
    const mergedRuns = [];
    runs.forEach(run => {
      const length = run.to - run.from;
      if (mergedRuns.length && length < MIN_COLOR_RUN_LENGTH) {
        mergedRuns[mergedRuns.length - 1].to = Math.max(mergedRuns[mergedRuns.length - 1].to, run.to);
      } else {
        mergedRuns.push(run);
      }
    });

    return mergedRuns.map(run => {
      const runPositions = positions.slice(run.from, run.to + 1);
      let valueSum = 0;

      for (let index = run.from; index <= run.to; index++) {
        valueSum += colorData.values[index];
      }

      const averageValue = valueSum / runPositions.length;
      const color = Cesium.Color.fromCssColorString(ColorScale.getColor(stops, averageValue));

      return {
        from: run.from,
        to: run.to,
        positions: runPositions,
        polyline: this.polylineCollection.add({
          positions: runPositions,
          width: 5,
          material: Cesium.Material.fromType('Color', { color })
        }),
        renderedCount: runPositions.length
      };
    });
  }

  /**
   * Shows or hides a color run, optionally revealing only its first points.
   * @param {object} run
   * @param {boolean} show
   * @param {number} pointCount - number of run points to show
   */
  renderRun(run, show, pointCount) {
    if (run.polyline.show !== show) {
      run.polyline.show = show;
    }
    if (!show) {
      run.renderedCount = -1;
      return;
    }
    if (run.renderedCount !== pointCount) {
      run.polyline.positions = run.positions.slice(0, pointCount);
      run.renderedCount = pointCount;
    }
  }

  /**
   * Before replay starts, the whole track stays visible. During replay the
   * full-track setting can also keep it visible regardless of elapsed time.
   * @param {number} [elapsedIndex]
   * @returns {number}
   */
  getTrackProgressIndex(elapsedIndex) {
    if (this.showFullTrack || !this.isDrawing) {
      return this.positions.length - 1;
    }
    return elapsedIndex !== undefined
      ? elapsedIndex
      : this.findPointIndex(this.getElapsedSeconds());
  }

  /**
   * Reveals the track up to the given point index, hiding the rest.
   * @param {number} index
   */
  applyTrackProgress(index) {
    const progressIndex = this.showFullTrack ? this.positions.length - 1 : index;
    this.progressIndex = progressIndex;

    this.trackRuns.forEach(run => {
      if (run.to <= progressIndex) {
        this.renderRun(run, true, run.positions.length);
      } else if (run.from < progressIndex) {
        const pointCount = progressIndex - run.from + 1;
        if (pointCount > 1) {
          this.renderRun(run, true, pointCount);
        } else {
          this.renderRun(run, false, 0);
        }
      } else {
        this.renderRun(run, false, 0);
      }
    });
  }

  /**
   * @param {boolean} showFullTrack - whether to always show the whole track
   */
  setFullTrack(showFullTrack) {
    this.showFullTrack = Boolean(showFullTrack);

    if (!this.positions.length) {
      return;
    }

    this.applyTrackProgress(this.getTrackProgressIndex());
  }

  updateTrackProgress(index) {
    const progressIndex = this.showFullTrack ? this.positions.length - 1 : index;
    if (!this.isDrawing || progressIndex === this.progressIndex) {
      return;
    }
    this.applyTrackProgress(progressIndex);
  }

  /**
   * Precomputes a smooth heading/pitch for every track point. Looking a few
   * points ahead avoids GPS jitter, and interpolating between these values
   * prevents the camera from jumping when a new point is reached.
   */
  computeCourse() {
    const Cesium = this.Cesium;
    const count = this.positions.length;
    const headings = new Array(count).fill(0);
    const pitches = new Array(count).fill(0);
    const valid = new Array(count).fill(false);
    let lastHeading = 0;
    let lastPitch = 0;

    for (let index = 0; index < count; index++) {
      const lookaheadIndex = Math.min(count - 1, index + HEADING_LOOKAHEAD_POINTS);
      headings[index] = lastHeading;
      pitches[index] = lastPitch;

      if (lookaheadIndex <= index) {
        continue;
      }

      const from = this.positions[index];
      const to = this.positions[lookaheadIndex];
      const direction = Cesium.Cartesian3.subtract(to, from, new Cesium.Cartesian3());

      if (Cesium.Cartesian3.magnitudeSquared(direction) < 1e-6) {
        continue;
      }

      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(from);
      const inverseEnu = Cesium.Matrix4.inverseTransformation(enu, new Cesium.Matrix4());
      const localDirection = Cesium.Matrix4.multiplyByPointAsVector(
        inverseEnu,
        direction,
        new Cesium.Cartesian3()
      );
      const horizontal = Math.sqrt(
        localDirection.x * localDirection.x + localDirection.y * localDirection.y
      );

      if (horizontal < 1e-6) {
        continue;
      }

      headings[index] = Math.atan2(localDirection.x, localDirection.y);
      pitches[index] = Math.atan2(localDirection.z, horizontal);
      lastHeading = headings[index];
      lastPitch = pitches[index];
      valid[index] = true;
    }

    // If the aircraft is stationary at the start, use the first real course
    // instead of briefly pointing north.
    const firstValid = valid.indexOf(true);
    if (firstValid > 0) {
      for (let index = 0; index < firstValid; index++) {
        headings[index] = headings[firstValid];
        pitches[index] = pitches[firstValid];
      }
    }

    // Estimate bank angles from the turn rate and ground speed. A window of a
    // few seconds each side keeps GPS jitter and sparse samples manageable.
    const banks = new Array(count).fill(0);
    for (let index = 0; index < count; index++) {
      const fromIndex = this.findPointIndex(this.times[index] - FPV_TURN_WINDOW_SECONDS);
      const toIndex = this.findPointIndex(this.times[index] + FPV_TURN_WINDOW_SECONDS);
      const deltaSeconds = this.times[toIndex] - this.times[fromIndex];

      if (toIndex <= fromIndex || deltaSeconds <= 0) {
        continue;
      }

      const fromCartographic = Cesium.Cartographic.fromCartesian(this.positions[fromIndex]);
      const toCartographic = Cesium.Cartographic.fromCartesian(this.positions[toIndex]);
      const meanLatitude = (fromCartographic.latitude + toCartographic.latitude) / 2;
      const east = (toCartographic.longitude - fromCartographic.longitude) *
        Math.cos(meanLatitude);
      const north = toCartographic.latitude - fromCartographic.latitude;
      const groundSpeed = Math.sqrt(east * east + north * north) *
        EARTH_RADIUS / deltaSeconds;

      if (groundSpeed < FPV_MIN_BANK_SPEED) {
        continue;
      }

      let headingDelta = headings[toIndex] - headings[fromIndex];
      headingDelta = (
        (headingDelta + Math.PI) % (2 * Math.PI) + 2 * Math.PI
      ) % (2 * Math.PI) - Math.PI;

      const turnRate = headingDelta / deltaSeconds;
      const bank = Math.atan((groundSpeed * turnRate) / GRAVITY);
      banks[index] = Math.max(-FPV_MAX_BANK, Math.min(FPV_MAX_BANK, bank));
    }

    // A small moving average removes single-point GPS spikes.
    const smoothedBanks = banks.map((bank, index) => {
      const previous = banks[Math.max(0, index - 1)];
      const next = banks[Math.min(count - 1, index + 1)];
      return (previous + bank + next) / 3;
    });

    this.courseHeadings = headings;
    this.coursePitches = pitches;
    this.courseBanks = smoothedBanks;
  }

  /**
   * @param {number} seconds - flight airtime in seconds
   * @returns {{heading: number, pitch: number, bank: number, index: number}}
   */
  getInterpolatedCourse(seconds) {
    const count = this.times.length;
    if (!count || !this.courseHeadings.length) {
      return { heading: 0, pitch: 0, bank: 0, index: 0 };
    }

    const index = this.findPointIndex(seconds);
    const nextIndex = Math.min(index + 1, count - 1);
    const start = this.times[index];
    const end = this.times[nextIndex];
    const ratio = end > start
      ? Math.max(0, Math.min(1, (seconds - start) / (end - start)))
      : 0;

    const startHeading = this.courseHeadings[index];
    const endHeading = this.courseHeadings[nextIndex];
    let headingDelta = endHeading - startHeading;
    headingDelta = (
      (headingDelta + Math.PI) % (2 * Math.PI) + 2 * Math.PI
    ) % (2 * Math.PI) - Math.PI;

    const startBank = this.courseBanks[index] || 0;
    const endBank = this.courseBanks[nextIndex] || 0;

    return {
      heading: startHeading + headingDelta * ratio,
      pitch: this.coursePitches[index] +
        (this.coursePitches[nextIndex] - this.coursePitches[index]) * ratio,
      bank: startBank + (endBank - startBank) * ratio,
      index
    };
  }

  /**
   * Damps course changes in real time so the camera turns smoothly.
   * @param {number} targetHeading
   * @param {number} targetPitch
   */
  smoothCameraAngles(targetHeading, targetPitch) {
    const now = Date.now();

    if (!this.lastCameraAngleUpdate) {
      this.smoothedHeading = targetHeading;
      this.smoothedPitch = targetPitch;
      this.lastCameraAngleUpdate = now;
      return;
    }

    const deltaSeconds = Math.min(0.1, (now - this.lastCameraAngleUpdate) / 1000);
    this.lastCameraAngleUpdate = now;

    if (deltaSeconds <= 0) {
      return;
    }

    const alpha = 1 - Math.exp(-deltaSeconds / 0.15);
    let headingDelta = targetHeading - this.smoothedHeading;
    headingDelta = (
      (headingDelta + Math.PI) % (2 * Math.PI) + 2 * Math.PI
    ) % (2 * Math.PI) - Math.PI;

    this.smoothedHeading += headingDelta * alpha;
    this.smoothedPitch += (targetPitch - this.smoothedPitch) * alpha;
  }

  /**
   * Damps the bank angle so turns ease in and out instead of snapping.
   * @param {number} targetRoll
   * @returns {number}
   */
  smoothCameraRoll(targetRoll) {
    const now = Date.now();

    if (!this.lastRollUpdate) {
      this.smoothedRoll = targetRoll;
      this.lastRollUpdate = now;
      return this.smoothedRoll;
    }

    const deltaSeconds = Math.min(0.1, (now - this.lastRollUpdate) / 1000);
    this.lastRollUpdate = now;

    if (deltaSeconds <= 0) {
      return this.smoothedRoll;
    }

    const alpha = 1 - Math.exp(-deltaSeconds / 0.2);
    this.smoothedRoll += (targetRoll - this.smoothedRoll) * alpha;
    return this.smoothedRoll;
  }

  createArrow(points) {
    const Cesium = this.Cesium;
    const positionProperty = new Cesium.SampledPositionProperty();
    this.positionProperty = positionProperty;

    points.forEach((point, index) => {
      const time = Cesium.JulianDate.addSeconds(
        this.clockStartTime,
        point.airtimeInSeconds,
        new Cesium.JulianDate()
      );
      positionProperty.addSample(time, this.positions[index]);
    });

    const color = Cesium.Color.fromCssColorString(ARROW_COLOR);
    this.arrowLength = 0;
    this.arrowBoundingSphere = new Cesium.BoundingSphere();
    this.arrowCenter = Cesium.Cartesian3.clone(this.positions[0] || Cesium.Cartesian3.ZERO);
    this.arrowShaftPosition = Cesium.Cartesian3.clone(this.arrowCenter);
    this.arrowHeadPosition = Cesium.Cartesian3.clone(this.arrowCenter);
    this.arrowQuaternion = Cesium.Quaternion.IDENTITY;
    this.arrowBillboardRotation = 0;

    // The arrow is a real 3D object: a cylinder shaft and a cone head,
    // oriented along the 3D flight direction (including climb/sink).
    this.arrowShaft = this.viewer.entities.add({
      position: new Cesium.CallbackProperty(() => this.arrowShaftPosition, false),
      orientation: new Cesium.CallbackProperty(() => this.arrowQuaternion, false),
      cylinder: {
        length: 1,
        topRadius: 0.03,
        bottomRadius: 0.03,
        material: color
      }
    });
    this.arrowHead = this.viewer.entities.add({
      position: new Cesium.CallbackProperty(() => this.arrowHeadPosition, false),
      orientation: new Cesium.CallbackProperty(() => this.arrowQuaternion, false),
      cylinder: {
        length: 1,
        topRadius: 0,
        bottomRadius: 0.075,
        material: color
      }
    });
    // 2D and Columbus view can't use a sensibly scaled 3D arrow, so they use
    // this screen-space marker instead.
    this.arrowBillboard = this.viewer.entities.add({
      position: new Cesium.CallbackProperty(() => this.arrowCenter, false),
      billboard: {
        image: ARROW_ICON,
        width: 40,
        height: 40,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        rotation: new Cesium.CallbackProperty(() => this.arrowBillboardRotation, false),
        show: false
      }
    });

    this.arrowShaft.viewFrom = new Cesium.Cartesian3(0, -2500, 1200);

    return this.arrowShaft;
  }

  /**
   * Points the 3D arrow along the flight direction at the given point,
   * including vertical direction (climb/sink).
   * @param {number} index
   */
  updateArrow(index) {
    if (!this.arrowShaft || !this.positions.length || !this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    const Cesium = this.Cesium;
    const time = this.viewer.clock.currentTime;
    const sampledPosition = this.positionProperty && this.positionProperty.getValue(time);
    const center = sampledPosition || this.positions[index];
    const course = this.getInterpolatedCourse(this.getElapsedSeconds());

    this.arrowCenter = center;
    this.updateArrowDisplay();

    // The billboard (2D/Columbus) points along the map bearing.
    this.arrowBillboardRotation = -course.heading;
    this.updateArrowScale(center);

    const pitch = Math.max(
      -Cesium.Math.toRadians(89),
      Math.min(Cesium.Math.toRadians(89), course.pitch)
    );
    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(center);
    const localDirection = new Cesium.Cartesian3(
      Math.cos(pitch) * Math.sin(course.heading),
      Math.cos(pitch) * Math.cos(course.heading),
      Math.sin(pitch)
    );
    const direction = Cesium.Matrix4.multiplyByPointAsVector(
      enu,
      localDirection,
      new Cesium.Cartesian3()
    );

    if (Cesium.Cartesian3.magnitudeSquared(direction) < 1e-6) {
      return;
    }
    Cesium.Cartesian3.normalize(direction, direction);

    const shaftOffset = -this.arrowLength * 0.225;
    const headOffset = this.arrowLength * 0.275;
    this.arrowShaftPosition = Cesium.Cartesian3.add(
      center,
      Cesium.Cartesian3.multiplyByScalar(direction, shaftOffset, new Cesium.Cartesian3()),
      new Cesium.Cartesian3()
    );
    this.arrowHeadPosition = Cesium.Cartesian3.add(
      center,
      Cesium.Cartesian3.multiplyByScalar(direction, headOffset, new Cesium.Cartesian3()),
      new Cesium.Cartesian3()
    );

    // Build an orientation whose local z-axis points along the flight direction.
    let xAxis = Cesium.Cartesian3.cross(Cesium.Cartesian3.UNIT_Z, direction, new Cesium.Cartesian3());
    if (Cesium.Cartesian3.magnitudeSquared(xAxis) < 1e-8) {
      xAxis = Cesium.Cartesian3.clone(Cesium.Cartesian3.UNIT_X);
    } else {
      Cesium.Cartesian3.normalize(xAxis, xAxis);
    }
    const yAxis = Cesium.Cartesian3.cross(direction, xAxis, new Cesium.Cartesian3());

    const rotation = new Cesium.Matrix3(
      xAxis.x, yAxis.x, direction.x,
      xAxis.y, yAxis.y, direction.y,
      xAxis.z, yAxis.z, direction.z
    );
    this.arrowQuaternion = Cesium.Quaternion.fromRotationMatrix(rotation);
  }

  /**
   * Repositions the arrow at the current replay time, e.g. after a scene mode change.
   */
  getElapsedSeconds() {
    if (!this.clockStartTime || !this.viewer || this.viewer.isDestroyed()) {
      return 0;
    }
    return this.Cesium.JulianDate.secondsDifference(
      this.viewer.clock.currentTime,
      this.clockStartTime
    );
  }

  getCurrentIndex() {
    if (!this.times.length) {
      return 0;
    }
    return this.findPointIndex(this.getElapsedSeconds());
  }

  updateArrowAtCurrentTime() {
    if (!this.clockStartTime || !this.times.length || !this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    this.updateArrow(this.getCurrentIndex());
  }

  /**
   * Shows the 3D arrow in 3D and the flat marker in 2D/Columbus view.
   */
  updateArrowDisplay() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    const is3d = this.viewer.scene.mode === this.Cesium.SceneMode.SCENE3D;
    const show3dArrow = is3d && !this.fpvEnabled;
    const showBillboard = !is3d && !this.fpvEnabled;

    if (this.arrowShaft && this.arrowShaft.show !== show3dArrow) {
      this.arrowShaft.show = show3dArrow;
    }
    if (this.arrowHead && this.arrowHead.show !== show3dArrow) {
      this.arrowHead.show = show3dArrow;
    }
    if (this.arrowBillboard && this.arrowBillboard.billboard.show !== showBillboard) {
      this.arrowBillboard.billboard.show = showBillboard;
    }
  }

  /**
   * Keeps the 3D arrow roughly the same size on screen regardless of zoom.
   * Columbus view uses a different projection, so it uses the billboard
   * marker instead and never reaches this method.
   * @param {Cartesian3} center
   */
  updateArrowScale(center) {
    if (!this.arrowShaft || !this.arrowHead || !this.viewer ||
      this.viewer.scene.mode !== this.Cesium.SceneMode.SCENE3D
    ) {
      return;
    }
    const scene = this.viewer.scene;
    this.arrowBoundingSphere.center = center;
    this.arrowBoundingSphere.radius = 0;
    const pixelSize = this.viewer.camera.getPixelSize(
      this.arrowBoundingSphere,
      scene.drawingBufferWidth,
      scene.drawingBufferHeight
    );

    if (!Number.isFinite(pixelSize) || pixelSize <= 0) {
      return;
    }

    // The camera can still be far away while it flies to the track. Keep the
    // arrow from briefly becoming a huge object in the scene.
    const maxLength = Math.max(500, (this.trackRadius || 0) * 0.25);
    const targetLength = Math.min(pixelSize * 46, maxLength);
    if (this.arrowLength && Math.abs(targetLength - this.arrowLength) / this.arrowLength < 0.25) {
      return;
    }
    this.arrowLength = targetLength;

    this.arrowShaft.cylinder.length = targetLength * 0.55;
    this.arrowShaft.cylinder.topRadius = targetLength * 0.035;
    this.arrowShaft.cylinder.bottomRadius = targetLength * 0.035;
    this.arrowHead.cylinder.length = targetLength * 0.45;
    this.arrowHead.cylinder.topRadius = 0;
    this.arrowHead.cylinder.bottomRadius = targetLength * 0.12;
  }

  setUpClock(points) {
    const Cesium = this.Cesium;
    const startTime = Cesium.JulianDate.fromDate(new Date(2000, 0, 1, 0, 0, 0));
    const duration = points[points.length - 1].airtimeInSeconds;

    this.clockStartTime = startTime;

    const clock = this.viewer.clock;
    clock.startTime = startTime;
    clock.stopTime = Cesium.JulianDate.addSeconds(startTime, duration, new Cesium.JulianDate());
    clock.currentTime = Cesium.JulianDate.clone(startTime);
    clock.multiplier = 1;
    clock.shouldAnimate = false;
  }

  /**
   * Keeps the current 3D camera heading and pitch (clamped to a usable
   * downward look angle) so moving to another track sector doesn't reset
   * the view direction. Falls back to the north-up 45° view in 2D modes.
   * @returns {{heading: number, pitch: number}}
   */
  getFitOrientation() {
    const fallback = { heading: DEFAULT_FIT_HEADING, pitch: DEFAULT_FIT_PITCH };
    if (!this.viewer || !this.viewer.camera) {
      return fallback;
    }
    const scene = this.viewer.scene;
    const sceneMode = scene && scene.mode;
    const SceneMode = this.Cesium && this.Cesium.SceneMode;
    if (SceneMode && sceneMode !== undefined && sceneMode !== SceneMode.SCENE3D) {
      return fallback;
    }
    const camera = this.viewer.camera;
    const heading = Number.isFinite(camera.heading) ? camera.heading : fallback.heading;
    const cameraPitch = Number.isFinite(camera.pitch) ? camera.pitch : fallback.pitch;
    const pitch = Math.max(MIN_FIT_PITCH, Math.min(MAX_FIT_PITCH, cameraPitch));
    return { heading, pitch };
  }

  /**
   * Fit-the-view camera for the whole track or for the range kept by fitTrackRange.
   * By default the current camera direction is kept; pass preserveDirection false
   * to use the default north-up 45° view.
   * @param {{preserveDirection?: boolean}} [options]
   */
  fitTrack(options = {}) {
    if (!this.positions.length) {
      return;
    }
    const Cesium = this.Cesium;
    let boundingSphere = null;
    if (this.trackRange) {
      const start = Math.max(0, Math.min(this.trackRange.startIndex, this.positions.length - 1));
      const end = Math.max(0, Math.min(this.trackRange.endIndex, this.positions.length - 1));
      if (start <= end) {
        boundingSphere = Cesium.BoundingSphere.fromPoints(this.positions.slice(start, end + 1));
      }
    }
    if (!boundingSphere) {
      boundingSphere = this.trackBoundingSphere || Cesium.BoundingSphere.fromPoints(this.positions);
    }
    if (!Number.isFinite(boundingSphere.radius) || boundingSphere.radius < 1) {
      boundingSphere = new Cesium.BoundingSphere(boundingSphere.center, 1);
    }
    const orientation = options.preserveDirection === false
      ? { heading: DEFAULT_FIT_HEADING, pitch: DEFAULT_FIT_PITCH }
      : this.getFitOrientation();

    this.viewer.camera.flyToBoundingSphere(boundingSphere, {
      duration: 1.5,
      offset: new Cesium.HeadingPitchRange(
        orientation.heading,
        orientation.pitch,
        Math.max(boundingSphere.radius * 3, 2000)
      )
    });
  }

  /**
   * Zoom/pan the 3D view to the given track point range. Without a range the
   * whole track is shown again. The range is remembered so recentering and
   * leaving follow mode keep the chart-zoomed sector.
   * @param {number} [startIndex]
   * @param {number} [endIndex]
   */
  fitTrackRange(startIndex, endIndex) {
    if (!this.positions.length) {
      return;
    }
    if (startIndex === undefined || startIndex === null ||
      endIndex === undefined || endIndex === null
    ) {
      if (this.trackRange === null) {
        return;
      }
      this.trackRange = null;
    } else {
      const lastIndex = this.positions.length - 1;
      const start = Math.max(0, Math.min(startIndex, lastIndex));
      const end = Math.max(0, Math.min(endIndex, lastIndex));
      this.trackRange = {
        startIndex: Math.min(start, end),
        endIndex: Math.max(start, end)
      };
    }

    // While replaying, following the glider or looking through the FPV camera
    // another camera controller owns the view. Keep the range for later.
    if (this.followEnabled || this.fpvEnabled || this.isPlaying()) {
      return;
    }
    this.fitTrack();
  }

  /**
   * @param {{values: number[], stops: Array<{value: number, color: string}>}} [colorData]
   */
  setTrackColors(colorData) {
    if (!this.viewer || this.viewer.isDestroyed() || !this.positions.length) {
      return;
    }

    this.trackRuns.forEach(run => this.polylineCollection.remove(run.polyline));
    this.trackRuns = this.createTrackRuns(this.positions, colorData);

    if (this.isDrawing) {
      const elapsedSeconds = this.Cesium.JulianDate.secondsDifference(
        this.viewer.clock.currentTime,
        this.clockStartTime
      );
      this.progressIndex = -1;
      this.applyTrackProgress(this.findPointIndex(elapsedSeconds));
    }
  }

  /**
   * Moves the replay to the given point index without playing:
   * reveals the track up to that point and parks the arrow there.
   * Pressing Play afterwards continues from this position.
   * @param {number} index
   */
  seekToIndex(index) {
    if (!this.viewer || this.viewer.isDestroyed() || !this.clockStartTime || !this.times.length) {
      return;
    }
    const Cesium = this.Cesium;
    const clampedIndex = Math.max(0, Math.min(index, this.times.length - 1));
    const seconds = this.times[clampedIndex];

    this.viewer.clock.shouldAnimate = false;
    this.viewer.clock.currentTime = Cesium.JulianDate.addSeconds(
      this.clockStartTime,
      seconds,
      new Cesium.JulianDate()
    );
    this.isDrawing = true;
    this.progressIndex = -1;
    this.applyTrackProgress(clampedIndex);
    this.updateArrow(clampedIndex);

    if (this.fpvEnabled) {
      this.lastCameraAngleUpdate = 0;
      this.lastRollUpdate = 0;
      this.updateFpvCamera();
    } else if (this.followEnabled && this.viewer.scene.mode === this.Cesium.SceneMode.SCENE3D) {
      this.lastCameraAngleUpdate = 0;
      this.updateFollowCamera();
    }
  }

  handleTick(clock) {
    if (!this.clockStartTime || !this.times.length) {
      return;
    }
    const Cesium = this.Cesium;
    const elapsedSeconds = Cesium.JulianDate.secondsDifference(clock.currentTime, this.clockStartTime);
    const index = this.findPointIndex(elapsedSeconds);

    this.updateTrackProgress(index);
    this.updateArrow(index);

    if (this.fpvEnabled) {
      this.updateFpvCamera();
    } else if (this.followEnabled && this.viewer.scene.mode === this.Cesium.SceneMode.SCENE3D) {
      this.updateFollowCamera();
    }

    this.notifyViewChange();

    if (this.tickListener) {
      this.tickListener(elapsedSeconds);
    }
  }

  notifyViewChange() {
    if (!this.viewListener || !this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    const now = Date.now();
    if (now - this.lastViewInfoUpdate < 200) {
      return;
    }
    this.lastViewInfoUpdate = now;
    this.viewListener(this.getViewInfo());
  }

  /**
   * Bearing and viewport-center position of the current camera.
   * @returns {object|null}
   */
  getViewInfo() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return null;
    }

    const Cesium = this.Cesium;
    const camera = this.viewer.camera;
    const scene = this.viewer.scene;
    const canvas = scene.canvas;
    const center = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
    let cartographic = null;

    const ray = camera.getPickRay(center);
    if (ray && scene.globe) {
      const cartesian = scene.globe.pick(ray, scene);
      if (cartesian) {
        cartographic = Cesium.Cartographic.fromCartesian(cartesian);
      }
    }
    if (!cartographic) {
      const cartesian = camera.pickEllipsoid(center, scene.globe.ellipsoid);
      if (cartesian) {
        cartographic = Cesium.Cartographic.fromCartesian(cartesian);
      }
    }

    let bearing = camera.heading * 180 / Math.PI;
    bearing = ((bearing % 360) + 360) % 360;

    const course = this.getInterpolatedCourse(this.getElapsedSeconds());
    let flightBearing = course.heading * 180 / Math.PI;
    flightBearing = ((flightBearing % 360) + 360) % 360;

    return {
      bearing: Math.round(bearing * 10) / 10,
      flightBearing: Math.round(flightBearing * 10) / 10,
      lat: cartographic ? Math.round(Cesium.Math.toDegrees(cartographic.latitude) * 100000) / 100000 : null,
      lng: cartographic ? Math.round(Cesium.Math.toDegrees(cartographic.longitude) * 100000) / 100000 : null
    };
  }

  /**
   * Binary search of the last point whose airtime is not greater than the given time.
   * @param {number} elapsedSeconds
   * @returns {number}
   */
  findPointIndex(elapsedSeconds) {
    let low = 0;
    let high = this.times.length - 1;

    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (this.times[middle] <= elapsedSeconds) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }

    return low;
  }

  play() {
    if (!this.viewer || this.viewer.isDestroyed() || !this.clockStartTime) {
      return;
    }
    const Cesium = this.Cesium;
    const clock = this.viewer.clock;

    if (Cesium.JulianDate.greaterThanOrEquals(clock.currentTime, clock.stopTime)) {
      this.restart();
      return;
    }

    if (!this.isDrawing) {
      this.isDrawing = true;
      this.progressIndex = -1;
      const elapsedSeconds = Cesium.JulianDate.secondsDifference(clock.currentTime, this.clockStartTime);
      this.applyTrackProgress(this.findPointIndex(elapsedSeconds));
    }

    clock.shouldAnimate = true;
  }

  pause() {
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.clock.shouldAnimate = false;
    }
  }

  isPlaying() {
    return Boolean(this.viewer && !this.viewer.isDestroyed() && this.viewer.clock.shouldAnimate);
  }

  restart() {
    if (!this.viewer || this.viewer.isDestroyed() || !this.clockStartTime) {
      return;
    }
    this.viewer.clock.currentTime = this.Cesium.JulianDate.clone(this.clockStartTime);
    this.isDrawing = true;
    this.progressIndex = -1;
    this.applyTrackProgress(0);
    this.viewer.clock.shouldAnimate = true;
  }

  setMultiplier(multiplier) {
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.clock.multiplier = multiplier;
    }
  }

  /**
   * Follows the glider from behind, looking along its direction of travel.
   * In 2D/Columbus view it falls back to Cesium's tracked entity.
   * @param {boolean} follow
   */
  setFollow(follow) {
    if (this.fpvEnabled) {
      return;
    }

    const enabled = Boolean(follow);
    if (this.followEnabled === enabled) {
      return;
    }
    this.followEnabled = enabled;

    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    if (enabled) {
      this.viewer.trackedEntity = undefined;
      this.viewer.camera.cancelFlight();
      this.applyFollowForCurrentMode();
    } else {
      this.viewer.trackedEntity = undefined;
      this.viewer.scene.screenSpaceCameraController.enableInputs = true;
      this.fitTrack();
    }
  }

  applyFollowForCurrentMode() {
    if (!this.followEnabled || !this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    if (this.viewer.scene.mode === this.Cesium.SceneMode.SCENE3D) {
      this.viewer.trackedEntity = undefined;
      this.viewer.scene.screenSpaceCameraController.enableInputs = false;
      this.lastCameraAngleUpdate = 0;
      this.updateFollowCamera();
      return;
    }

    this.viewer.scene.screenSpaceCameraController.enableInputs = true;
    this.viewer.trackedEntity = this.glider;
  }

  /**
   * Chase camera behind the glider, looking along the direction of travel.
   */
  updateFollowCamera() {
    if (!this.followEnabled || !this.viewer || this.viewer.isDestroyed() ||
      this.viewer.scene.mode !== this.Cesium.SceneMode.SCENE3D || !this.positions.length
    ) {
      return;
    }

    const Cesium = this.Cesium;
    const time = this.viewer.clock.currentTime;
    const sampledPosition = this.positionProperty && this.positionProperty.getValue(time);
    const course = this.getInterpolatedCourse(this.getElapsedSeconds());
    const basePosition = sampledPosition || this.positions[course.index];

    const targetPitch = Math.max(
      Cesium.Math.toRadians(-45),
      Math.min(Cesium.Math.toRadians(30), course.pitch)
    );
    this.smoothCameraAngles(course.heading, targetPitch);

    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(basePosition);
    const localOffset = new Cesium.Cartesian3(
      -Math.sin(this.smoothedHeading) * FOLLOW_DISTANCE,
      -Math.cos(this.smoothedHeading) * FOLLOW_DISTANCE,
      0
    );
    const worldOffset = Cesium.Matrix4.multiplyByPointAsVector(
      enu,
      localOffset,
      new Cesium.Cartesian3()
    );
    let cameraPosition = Cesium.Cartesian3.add(
      basePosition,
      worldOffset,
      new Cesium.Cartesian3()
    );
    const cameraCartographic = Cesium.Cartographic.fromCartesian(cameraPosition);
    const terrainHeight = this.viewer.scene.globe.getHeight(cameraCartographic);
    const minHeight = Number.isFinite(terrainHeight)
      ? terrainHeight + 20
      : cameraCartographic.height;
    const cameraHeight = Math.max(cameraCartographic.height + FOLLOW_HEIGHT, minHeight);
    cameraPosition = Cesium.Cartesian3.fromRadians(
      cameraCartographic.longitude,
      cameraCartographic.latitude,
      cameraHeight
    );

    // Point the camera at the glider, so it stays centered even while the
    // course and terrain clearance change.
    const cameraEnu = Cesium.Transforms.eastNorthUpToFixedFrame(cameraPosition);
    const inverseEnu = Cesium.Matrix4.inverseTransformation(cameraEnu, new Cesium.Matrix4());
    const toGlider = Cesium.Cartesian3.subtract(
      basePosition,
      cameraPosition,
      new Cesium.Cartesian3()
    );
    const localDirection = Cesium.Matrix4.multiplyByPointAsVector(
      inverseEnu,
      toGlider,
      new Cesium.Cartesian3()
    );
    const horizontal = Math.sqrt(
      localDirection.x * localDirection.x + localDirection.y * localDirection.y
    );
    const lookHeading = Math.atan2(localDirection.x, localDirection.y);
    const lookPitch = Math.atan2(localDirection.z, horizontal || 1e-9);

    this.viewer.camera.setView({
      destination: cameraPosition,
      orientation: {
        heading: lookHeading,
        pitch: lookPitch,
        roll: 0
      }
    });
  }

  /**
   * Toggles a first-person camera looking along the flight direction.
   * In this mode dragging on the map looks around; the default camera
   * controls are disabled until FPV is turned off.
   * @param {boolean} enabled
   */
  setFpvEnabled(enabled) {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    const enable = Boolean(enabled);

    if (this.fpvEnabled === enable && !this.pendingFpvEnable) {
      return;
    }

    // FPV needs a real 3D camera.
    if (enable && this.viewer.scene.mode !== this.Cesium.SceneMode.SCENE3D) {
      this.pendingFpvEnable = true;
      this.setSceneMode('3d');
      return;
    }

    this.pendingFpvEnable = false;
    this.fpvEnabled = enable;
    this.fpvDragging = false;
    this.fpvPointerId = null;
    this.fpvFreeLook = false;
    this.fpvManualHeading = 0;
    this.fpvManualPitch = 0;
    this.fpvForwardOffset = 0;

    if (enable) {
      this.followEnabled = false;
    }

    this.viewer.scene.screenSpaceCameraController.enableInputs = !enable;

    if (enable) {
      this.viewer.trackedEntity = undefined;
      this.viewer.camera.cancelFlight();
      this.fpvDefaultNear = this.viewer.camera.frustum.near;
      this.viewer.camera.frustum.near = 0.1;
      if (this.fpvCanvas) {
        this.fpvCanvas.style.cursor = 'grab';
      }
      this.lastCameraAngleUpdate = 0;
      this.lastRollUpdate = 0;
      this.smoothedRoll = 0;
      this.updateArrowDisplay();
      this.updateFpvCamera();
    } else {
      if (this.fpvDefaultNear !== null) {
        this.viewer.camera.frustum.near = this.fpvDefaultNear;
        this.fpvDefaultNear = null;
      }
      if (this.fpvCanvas) {
        this.fpvCanvas.style.cursor = '';
      }
      this.lastCameraAngleUpdate = 0;
      this.lastRollUpdate = 0;
      this.smoothedRoll = 0;
      this.updateArrowDisplay();
      this.fitTrack();
    }
  }

  /**
   * Positions the camera at the current flight point and looks along the
   * interpolated flight direction, plus any look-around offsets.
   */
  updateFpvCamera() {
    if (!this.fpvEnabled || !this.viewer || this.viewer.isDestroyed() ||
      this.viewer.scene.mode !== this.Cesium.SceneMode.SCENE3D || !this.positions.length
    ) {
      return;
    }

    const Cesium = this.Cesium;
    const time = this.viewer.clock.currentTime;
    const sampledPosition = this.positionProperty && this.positionProperty.getValue(time);
    const course = this.getInterpolatedCourse(this.getElapsedSeconds());
    const pointPosition = this.positions[course.index];
    const basePosition = sampledPosition || pointPosition;

    const maxLookPitch = Cesium.Math.toRadians(80);
    let heading;
    let pitch;

    if (this.fpvFreeLook) {
      // Keep the view angle the pilot chose, even while the flight path turns.
      heading = this.fpvManualHeading;
      pitch = Math.max(-maxLookPitch, Math.min(maxLookPitch, this.fpvManualPitch));
    } else {
      // Exaggerate the flight-path pitch a little so climbs and sink read
      // clearly, while keeping steep dives from looking straight down.
      const targetPitch = Math.max(
        -FPV_MAX_SINK_PITCH,
        Math.min(FPV_MAX_CLIMB_PITCH, course.pitch * FPV_PITCH_STRETCH)
      );
      this.smoothCameraAngles(course.heading, targetPitch);
      heading = this.smoothedHeading;
      pitch = Math.max(-maxLookPitch, Math.min(maxLookPitch, this.smoothedPitch));
    }

    const roll = this.smoothCameraRoll((course.bank || 0) * FPV_BANK_SIGN);

    let targetPosition = basePosition;
    if (this.fpvForwardOffset) {
      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(basePosition);
      const localForward = new Cesium.Cartesian3(
        Math.cos(pitch) * Math.sin(heading),
        Math.cos(pitch) * Math.cos(heading),
        Math.sin(pitch)
      );
      const worldForward = Cesium.Matrix4.multiplyByPointAsVector(
        enu,
        localForward,
        new Cesium.Cartesian3()
      );
      targetPosition = Cesium.Cartesian3.add(
        basePosition,
        Cesium.Cartesian3.multiplyByScalar(
          worldForward,
          this.fpvForwardOffset,
          new Cesium.Cartesian3()
        ),
        new Cesium.Cartesian3()
      );
    }

    const targetCartographic = Cesium.Cartographic.fromCartesian(targetPosition);
    const terrainHeight = this.viewer.scene.globe.getHeight(targetCartographic);
    // A little clearance above the rendered terrain keeps the camera from
    // ending up inside the terrain mesh right after launch.
    const minEyeHeight = Number.isFinite(terrainHeight)
      ? terrainHeight + 10
      : targetCartographic.height + 5;
    const eyeHeight = Math.max(targetCartographic.height + 5, minEyeHeight);
    const cameraPosition = Cesium.Cartesian3.fromRadians(
      targetCartographic.longitude,
      targetCartographic.latitude,
      eyeHeight
    );

    // Apply the chosen heading/pitch, banking into turns so the horizon tilts
    // naturally in curves.
    this.viewer.camera.setView({
      destination: cameraPosition,
      orientation: {
        heading,
        pitch,
        roll
      }
    });
  }

  /**
   * Drops any look-around offsets and snaps the view back along the
   * flight direction.
   */
  resetFpvView() {
    if (!this.fpvEnabled) {
      return;
    }
    this.fpvFreeLook = false;
    this.fpvManualHeading = 0;
    this.fpvManualPitch = 0;
    this.fpvForwardOffset = 0;
    this.lastCameraAngleUpdate = 0;
    this.lastRollUpdate = 0;
    this.smoothedRoll = 0;
    this.updateFpvCamera();
  }

  beginFpvFreeLook() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    this.fpvFreeLook = true;
    this.fpvManualHeading = this.viewer.camera.heading;
    this.fpvManualPitch = this.viewer.camera.pitch;
  }

  adjustFpvLook(headingDelta, pitchDelta) {
    if (!this.fpvEnabled) {
      return;
    }
    if (!this.fpvFreeLook) {
      this.beginFpvFreeLook();
    }
    this.fpvManualHeading += headingDelta;
    this.fpvManualPitch += pitchDelta;

    const maxPitch = this.Cesium.Math.toRadians(80);
    this.fpvManualPitch = Math.max(-maxPitch, Math.min(maxPitch, this.fpvManualPitch));
    this.updateFpvCamera();
  }

  /**
   * @param {'left'|'right'|'up'|'down'} direction
   * @param {number} [multiplier]
   */
  look(direction, multiplier = 1) {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    const Cesium = this.Cesium;

    if (this.fpvEnabled) {
      const yawStep = Cesium.Math.toRadians(4) * multiplier;
      const pitchStep = Cesium.Math.toRadians(3) * multiplier;
      if (direction === 'left') {
        this.adjustFpvLook(-yawStep, 0);
      } else if (direction === 'right') {
        this.adjustFpvLook(yawStep, 0);
      } else if (direction === 'up') {
        this.adjustFpvLook(0, pitchStep);
      } else if (direction === 'down') {
        this.adjustFpvLook(0, -pitchStep);
      }
      return;
    }

    if (this.viewer.scene.mode !== Cesium.SceneMode.SCENE3D) {
      return;
    }

    const step = Cesium.Math.toRadians(4) * multiplier;
    const camera = this.viewer.camera;
    let heading = Number.isFinite(camera.heading) ? camera.heading : 0;
    let pitch = Number.isFinite(camera.pitch) ? camera.pitch : 0;

    if (direction === 'left') {
      heading -= step;
    } else if (direction === 'right') {
      heading += step;
    } else if (direction === 'up') {
      pitch += step;
    } else if (direction === 'down') {
      pitch -= step;
    }

    pitch = Math.max(-Cesium.Math.toRadians(89), Math.min(Cesium.Math.toRadians(89), pitch));

    // Set heading/pitch with zero roll so the horizon never tilts.
    camera.setView({
      destination: camera.positionWC,
      orientation: { heading, pitch, roll: 0 }
    });
  }

  /**
   * @param {'forward'|'backward'|'up'|'down'} direction
   * @param {number} [multiplier]
   */
  move(direction, multiplier = 1) {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }

    const Cesium = this.Cesium;
    const is3d = this.viewer.scene.mode === Cesium.SceneMode.SCENE3D;

    if (this.fpvEnabled) {
      if (direction === 'forward' || direction === 'backward') {
        const step = 25 * multiplier;
        this.fpvForwardOffset = Math.max(
          -FPV_MAX_FORWARD_OFFSET,
          Math.min(
            FPV_MAX_FORWARD_OFFSET,
            this.fpvForwardOffset + (direction === 'forward' ? step : -step)
          )
        );
        this.updateFpvCamera();
      }
      return;
    }

    const camera = this.viewer.camera;
    const amount = Math.max(10, camera.positionCartographic.height * 0.03) * multiplier;

    if (direction === 'forward') {
      camera.moveForward(amount);
    } else if (direction === 'backward') {
      camera.moveBackward(amount);
    } else if (is3d && direction === 'up') {
      camera.moveUp(amount);
    } else if (is3d && direction === 'down') {
      camera.moveDown(amount);
    }
  }

  recenterView() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    if (this.fpvEnabled) {
      this.resetFpvView();
    } else {
      this.trackRange = null;
      this.fitTrack({ preserveDirection: false });
      if (this.onResetView) {
        this.onResetView();
      }
    }
  }

  handleFpvPointerDown(event) {
    if (!this.fpvEnabled || event.button !== 0 || !this.fpvCanvas) {
      return;
    }
    event.preventDefault();
    this.fpvDragging = true;
    this.fpvPointerId = event.pointerId;
    this.fpvLastX = event.clientX;
    this.fpvLastY = event.clientY;
    this.fpvCanvas.style.cursor = 'grabbing';

    if (this.fpvCanvas.setPointerCapture) {
      this.fpvCanvas.setPointerCapture(event.pointerId);
    }
  }

  handleFpvPointerMove(event) {
    if (!this.fpvEnabled || !this.fpvDragging) {
      return;
    }
    event.preventDefault();

    const deltaX = event.clientX - this.fpvLastX;
    const deltaY = event.clientY - this.fpvLastY;
    this.fpvLastX = event.clientX;
    this.fpvLastY = event.clientY;

    if (!this.fpvFreeLook) {
      this.beginFpvFreeLook();
    }

    this.fpvManualHeading += deltaX * 0.005;
    this.fpvManualPitch -= deltaY * 0.005;

    const maxPitch = this.Cesium.Math.toRadians(80);
    this.fpvManualPitch = Math.max(-maxPitch, Math.min(maxPitch, this.fpvManualPitch));

    this.updateFpvCamera();
  }

  handleFpvPointerUp() {
    if (!this.fpvDragging) {
      return;
    }
    this.fpvDragging = false;

    if (this.fpvCanvas && this.fpvPointerId !== null && this.fpvCanvas.releasePointerCapture) {
      try {
        this.fpvCanvas.releasePointerCapture(this.fpvPointerId);
      } catch (e) { /* the pointer may already be released */ }
    }
    this.fpvPointerId = null;
    if (this.fpvCanvas && this.fpvEnabled) {
      this.fpvCanvas.style.cursor = 'grab';
    }
  }

  focusMapRoot() {
    if (!this.mapRoot) {
      return;
    }
    try {
      this.mapRoot.focus({ preventScroll: true });
    } catch (e) {
      this.mapRoot.focus();
    }
  }

  focus() {
    this.focusMapRoot();
  }

  handleMapPointerDown() {
    this.focusMapRoot();
  }

  /**
   * Keyboard camera controls, active while the map itself has focus.
   * Arrow keys look around, +/- move forward/back, PageUp/PageDown move
   * up/down, R resets the view and Space toggles playback.
   * @param {KeyboardEvent} event
   */
  handleKeyDown(event) {
    if (!this.viewer || this.viewer.isDestroyed() || event.defaultPrevented) {
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const target = event.target;
    const tagName = target && target.tagName ? target.tagName.toLowerCase() : '';
    if (['input', 'select', 'textarea'].includes(tagName) || (target && target.isContentEditable)) {
      return;
    }

    const key = event.key;
    if (key === ' ' && (tagName === 'button' || tagName === 'a')) {
      return;
    }

    const normalizedKey = key.length === 1 ? key.toLowerCase() : key;
    const shiftFactor = event.shiftKey ? 3 : 1;
    let handled = true;

    if (normalizedKey === 'r') {
      this.recenterView();
    } else if (key === 'Home') {
      this.restart();
    } else if (key === ' ') {
      if (this.isPlaying()) {
        this.pause();
      } else {
        this.play();
      }
    } else if (key === 'ArrowLeft') {
      this.look('left', shiftFactor);
    } else if (key === 'ArrowRight') {
      this.look('right', shiftFactor);
    } else if (key === 'ArrowUp') {
      this.look('up', shiftFactor);
    } else if (key === 'ArrowDown') {
      this.look('down', shiftFactor);
    } else if (key === '+' || key === '=') {
      this.move('forward', shiftFactor);
    } else if (key === '-' || key === '_') {
      this.move('backward', shiftFactor);
    } else if (key === 'PageUp') {
      if (this.fpvEnabled || this.viewer.scene.mode !== this.Cesium.SceneMode.SCENE3D) {
        handled = false;
      } else {
        this.move('up', shiftFactor);
      }
    } else if (key === 'PageDown') {
      if (this.fpvEnabled || this.viewer.scene.mode !== this.Cesium.SceneMode.SCENE3D) {
        handled = false;
      } else {
        this.move('down', shiftFactor);
      }
    } else {
      handled = false;
    }

    if (handled) {
      event.preventDefault();
    }
  }

  /**
   * @param {'3d'|'2d'|'columbus'} mode
   */
  setSceneMode(mode) {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }
    const Cesium = this.Cesium;
    const scene = this.viewer.scene;
    const targetMode = {
      '2d': Cesium.SceneMode.SCENE2D,
      'columbus': Cesium.SceneMode.COLUMBUS_VIEW
    }[mode] || Cesium.SceneMode.SCENE3D;

    if (scene.mode === targetMode) {
      return;
    }

    if (targetMode !== Cesium.SceneMode.SCENE3D && this.fpvEnabled) {
      this.setFpvEnabled(false);
    }

    const handleMorphComplete = () => {
      scene.morphComplete.removeEventListener(handleMorphComplete);

      if (this.pendingFpvEnable) {
        this.pendingFpvEnable = false;
        this.setFpvEnabled(true);
        return;
      }

      this.updateArrowAtCurrentTime();
      if (this.followEnabled) {
        this.applyFollowForCurrentMode();
      } else {
        this.fitTrack();
      }
    };
    scene.morphComplete.addEventListener(handleMorphComplete);

    this.updateArrowAtCurrentTime();

    if (mode === '2d') {
      scene.morphTo2D(1.5);
    } else if (mode === 'columbus') {
      scene.morphToColumbusView(1.5);
    } else {
      scene.morphTo3D(1.5);
    }
  }

  destroy() {
    this.imageryRequestId++;
    this.baseImageryLayer = null;
    this.labelImageryLayer = null;
    this.fpvEnabled = false;
    this.followEnabled = false;
    this.pendingFpvEnable = false;
    this.fpvForwardOffset = 0;
    this.stopMeshRefresh();

    if (this.noteClickHandlerObject) {
      this.noteClickHandlerObject.destroy();
      this.noteClickHandlerObject = null;
    }
    this.noteEntities = [];
    this.noteEntityIds = {};
    this.notePoints = [];
    this.noteClickHandler = null;
    this.mediaEntities = [];
    this.mediaEntityIds = {};
    this.mediaPoints = [];
    this.mediaClickHandler = null;

    if (this.mapContainer) {
      this.mapContainer.removeEventListener('pointerdown', this.handleMapPointerDown);
      this.mapContainer = null;
    }

    if (this.mapRoot) {
      this.mapRoot.removeEventListener('keydown', this.handleKeyDown);
      this.mapRoot = null;
    }

    if (this.focusObserver) {
      this.focusObserver.disconnect();
      this.focusObserver = null;
    }

    if (this.fpvCanvas) {
      this.fpvCanvas.removeEventListener('pointerdown', this.handleFpvPointerDown);
      this.fpvCanvas.removeEventListener('pointermove', this.handleFpvPointerMove);
      this.fpvCanvas.removeEventListener('pointerup', this.handleFpvPointerUp);
      this.fpvCanvas.removeEventListener('pointercancel', this.handleFpvPointerUp);
      this.fpvCanvas = null;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.destroy();
    }
    this.viewer = null;
    this.positions = [];
    this.points = [];
    this.times = [];
    this.courseHeadings = [];
    this.coursePitches = [];
    this.courseBanks = [];
    this.positionProperty = null;
  }
}


const CesiumFacade = {
  createPromise: loadCesium,
  CesiumMap
};


export default CesiumFacade;
