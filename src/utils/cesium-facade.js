import ColorScale from './color-scale';
import MapProviderService from '../services/map-provider-service';
import { createTerrariumTerrainProvider } from './terrarium-terrain-provider';


const CESIUM_BASE_PATH = '/static/cesium/';
const DEFAULT_TRACK_COLOR = '#2aa7ff';
const ARROW_COLOR = '#e11d2e';
const COLOR_BUCKETS = 16;
const MIN_COLOR_RUN_LENGTH = 6;
const HEADING_LOOKAHEAD_POINTS = 5;
// Cesium ion asset 3: Bing Maps Aerial with Labels.
const ION_IMAGERY_ASSET_ID = 3;
const ESRI_WORLD_TOPO_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}';
const ESRI_WORLD_IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_TOPO_CREDIT = 'Tiles © Esri — National Geographic, HERE, Garmin, FAO, NOAA, USGS';
const ESRI_IMAGERY_CREDIT = 'Imagery © Esri, Maxar, Earthstar Geographics';
const MAP_STYLES = ['topo', 'satellite'];
const DEFAULT_MAP_STYLE = 'topo';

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
    this.glider = null;
    this.arrowShaft = null;
    this.arrowHead = null;
    this.ionToken = null;
    this.mapStyle = DEFAULT_MAP_STYLE;
    this.baseImageryLayer = null;
    this.imageryRequestId = 0;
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
    this.setUpImagery(ionToken);

    this.polylineCollection = this.viewer.scene.primitives.add(new Cesium.PolylineCollection());

    if (options.onTick) {
      this.tickListener = options.onTick;
    }
    this.viewer.clock.onTick.addEventListener(clock => this.handleTick(clock));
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

    const addLayer = provider => {
      if (!provider || requestId !== this.imageryRequestId ||
        !this.viewer || this.viewer.isDestroyed()
      ) {
        return;
      }
      this.baseImageryLayer = layers.addImageryProvider(provider);
    };

    const addEsriLayer = (url, credit) => {
      addLayer(new Cesium.UrlTemplateImageryProvider({
        url,
        maximumLevel: 19,
        credit: new Cesium.Credit(credit)
      }));
    };

    if (nextStyle === 'satellite') {
      if (this.ionToken) {
        // IonImageryProvider.fromAssetId is async in current Cesium versions.
        Cesium.IonImageryProvider.fromAssetId(ION_IMAGERY_ASSET_ID)
          .then(provider => addLayer(provider))
          .catch(() => addEsriLayer(ESRI_WORLD_IMAGERY_URL, ESRI_IMAGERY_CREDIT));
      } else {
        addEsriLayer(ESRI_WORLD_IMAGERY_URL, ESRI_IMAGERY_CREDIT);
      }
      return;
    }

    addEsriLayer(ESRI_WORLD_TOPO_URL, ESRI_TOPO_CREDIT);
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
   * Replaces the displayed track and, when points have airtime, the replay timeline.
   * @param {Array<{lat: number, lng: number, altitude: number, airtimeInSeconds: number}>} points
   * @param {{values: number[], stops: Array<{value: number, color: string}>}} [colorData]
   */
  setTrack(points, colorData) {
    const Cesium = this.Cesium;
    if (!this.viewer || this.viewer.isDestroyed() || !points || !points.length) {
      return;
    }

    this.clearTrack();

    this.points = points;
    this.positions = points.map(point => Cesium.Cartesian3.fromDegrees(point.lng, point.lat, point.altitude));
    this.times = points.map(point => point.airtimeInSeconds);

    this.trackRuns = this.createTrackRuns(this.positions, colorData);
    this.isDrawing = false;
    this.progressIndex = -1;
    this.setUpClock(points);
    this.glider = this.createArrow(points);
    this.updateArrow(0);

    this.fitTrack();
  }

  clearTrack() {
    if (!this.viewer || this.viewer.isDestroyed()) {
      return;
    }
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
    this.arrowShaft = null;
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

    const bucketColors = [];
    for (let index = 0; index < COLOR_BUCKETS; index++) {
      const value = min + ((index + 0.5) * range) / COLOR_BUCKETS;
      bucketColors.push(Cesium.Color.fromCssColorString(ColorScale.getColor(stops, value)));
    }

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
      return {
        from: run.from,
        to: run.to,
        positions: runPositions,
        polyline: this.polylineCollection.add({
          positions: runPositions,
          width: 5,
          material: Cesium.Material.fromType('Color', {
            color: bucketColors[run.bucket]
          })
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
   * Reveals the track up to the given point index, hiding the rest.
   * @param {number} index
   */
  applyTrackProgress(index) {
    this.progressIndex = index;

    this.trackRuns.forEach(run => {
      if (run.to <= index) {
        this.renderRun(run, true, run.positions.length);
      } else if (run.from < index) {
        const pointCount = index - run.from + 1;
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

  updateTrackProgress(index) {
    if (!this.isDrawing || index === this.progressIndex) {
      return;
    }
    this.applyTrackProgress(index);
  }

  createArrow(points) {
    const Cesium = this.Cesium;
    const positionProperty = new Cesium.SampledPositionProperty();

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
    this.arrowShaftPosition = Cesium.Cartesian3.clone(this.positions[0] || Cesium.Cartesian3.ZERO);
    this.arrowHeadPosition = Cesium.Cartesian3.clone(this.positions[0] || Cesium.Cartesian3.ZERO);
    this.arrowQuaternion = Cesium.Quaternion.IDENTITY;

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
    const center = this.positions[index];
    const lookahead = this.positions[Math.min(index + HEADING_LOOKAHEAD_POINTS, this.positions.length - 1)];
    const direction = Cesium.Cartesian3.subtract(lookahead, center, new Cesium.Cartesian3());

    if (Cesium.Cartesian3.magnitudeSquared(direction) < 1e-6) {
      return;
    }
    Cesium.Cartesian3.normalize(direction, direction);

    this.updateArrowScale(center);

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
   * Keeps the arrow roughly the same size on screen regardless of zoom.
   * @param {Cartesian3} center
   */
  updateArrowScale(center) {
    if (!this.arrowShaft || !this.arrowHead || !this.viewer) {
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

    const targetLength = pixelSize * 46;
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

  fitTrack() {
    if (!this.positions.length) {
      return;
    }
    const Cesium = this.Cesium;
    const boundingSphere = Cesium.BoundingSphere.fromPoints(this.positions);

    this.viewer.camera.flyToBoundingSphere(boundingSphere, {
      duration: 1.5,
      offset: new Cesium.HeadingPitchRange(
        Cesium.Math.toRadians(0),
        Cesium.Math.toRadians(-45),
        Math.max(boundingSphere.radius * 3, 2000)
      )
    });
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

    if (this.tickListener) {
      this.tickListener(elapsedSeconds);
    }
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
   * @param {boolean} follow - whether the camera follows the glider
   */
  setFollow(follow) {
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.trackedEntity = follow ? this.glider : undefined;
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

    const handleMorphComplete = () => {
      scene.morphComplete.removeEventListener(handleMorphComplete);
      this.fitTrack();
    };
    scene.morphComplete.addEventListener(handleMorphComplete);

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
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.destroy();
    }
    this.viewer = null;
    this.positions = [];
    this.points = [];
    this.times = [];
  }
}


const CesiumFacade = {
  createPromise: loadCesium,
  CesiumMap
};


export default CesiumFacade;
