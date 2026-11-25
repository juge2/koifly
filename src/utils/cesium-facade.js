import ColorScale from './color-scale';
import MapProviderService from '../services/map-provider-service';


const CESIUM_BASE_PATH = '/static/cesium/';
const DEFAULT_TRACK_COLOR = '#2aa7ff';
const HOVER_COLOR = '#ffd60a';
const COLOR_BUCKETS = 16;
const MIN_COLOR_RUN_LENGTH = 6;

const GLIDER_ICON_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">',
  '<circle cx="32" cy="32" r="28" fill="#e11d2e" stroke="#ffffff" stroke-width="4"/>',
  '<path d="M10 29 Q32 12 54 29 Q32 23 10 29 Z" fill="#ffffff"/>',
  '<path d="M18 27 L31 42" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>',
  '<path d="M46 27 L33 42" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>',
  '<circle cx="32" cy="45" r="4.5" fill="#ffffff"/>',
  '</svg>'
].join('');
const GLIDER_ICON = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(GLIDER_ICON_SVG);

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
    this.hoverPoint = null;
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

    this.setUpImagery(ionToken);

    this.polylineCollection = this.viewer.scene.primitives.add(new Cesium.PolylineCollection());

    if (options.onTick) {
      this.tickListener = options.onTick;
    }
    this.viewer.clock.onTick.addEventListener(clock => this.handleTick(clock));
  }

  setUpImagery(ionToken) {
    const Cesium = this.Cesium;
    const layers = this.viewer.imageryLayers;

    if (ionToken) {
      try {
        layers.addImageryProvider(new Cesium.IonImageryProvider({ assetId: 2 }));
      } catch (e) {
        layers.addImageryProvider(new Cesium.OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' }));
      }

      Cesium.createWorldTerrainAsync()
        .then(terrainProvider => {
          if (this.viewer && !this.viewer.isDestroyed()) {
            this.viewer.terrainProvider = terrainProvider;
          }
        })
        .catch(() => { /* keep the default ellipsoid terrain */ });
    } else {
      layers.addImageryProvider(new Cesium.OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' }));
    }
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
    this.glider = this.createGlider(points);
    this.hoverPoint = this.createHoverPoint();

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
    if (this.hoverPoint) {
      this.viewer.entities.remove(this.hoverPoint);
      this.hoverPoint = null;
    }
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

  createGlider(points) {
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

    const glider = this.viewer.entities.add({
      position: positionProperty,
      billboard: {
        image: GLIDER_ICON,
        width: 36,
        height: 36,
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new Cesium.NearFarScalar(1000, 1, 200000, 0.5)
      }
    });
    glider.viewFrom = new Cesium.Cartesian3(0, -2500, 1200);

    return glider;
  }

  createHoverPoint() {
    const Cesium = this.Cesium;
    return this.viewer.entities.add({
      show: false,
      point: {
        pixelSize: 12,
        color: Cesium.Color.fromCssColorString(HOVER_COLOR),
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      }
    });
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
   * @param {{lat: number, lng: number, altitude: number}|null} coords
   */
  setHoverPoint(coords) {
    if (!this.hoverPoint) {
      return;
    }
    if (!coords) {
      this.hoverPoint.show = false;
      return;
    }
    this.hoverPoint.position = this.Cesium.Cartesian3.fromDegrees(coords.lng, coords.lat, coords.altitude || 0);
    this.hoverPoint.show = true;
  }

  handleTick(clock) {
    if (!this.clockStartTime || !this.times.length) {
      return;
    }
    const Cesium = this.Cesium;
    const elapsedSeconds = Cesium.JulianDate.secondsDifference(clock.currentTime, this.clockStartTime);

    this.updateTrackProgress(this.findPointIndex(elapsedSeconds));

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
