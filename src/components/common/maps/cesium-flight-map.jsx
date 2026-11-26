import React from 'react';
import { arrayOf, bool, func, number, object, string } from 'prop-types';
import Altitude from '../../../utils/altitude';
import CesiumFacade, { CesiumMap } from '../../../utils/cesium-facade';
import dataService from '../../../services/data-service';
import MapProviderService from '../../../services/map-provider-service';
import terrainProfileService from '../../../services/terrain-profile-service';
import TrackVisualizationService from '../../../services/track-visualization-service';

require('./cesium-flight-map.less');


const STATS_STORAGE_KEY = 'koifly-cesium-stats-visible';
const MAP_STYLE_STORAGE_KEY = 'koifly-cesium-map-style';
const GROUND_SPEED_SMOOTHING = 10;
const SPEED_MULTIPLIERS = [1, 2, 5, 10, 20];
const COLOR_MODES = [
  { value: 'speed', text: 'Speed' },
  { value: 'lift', text: 'Climb / sink' }
];
const SCENE_MODES = [
  { value: '3d', text: '3D' },
  { value: '2d', text: '2D' },
  { value: 'columbus', text: 'Columbus' }
];
const MAP_STYLES = [
  { value: 'topo', text: 'Topo' },
  { value: 'satellite', text: 'Satellite' }
];


function formatElapsedTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = value => value.toString().padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`;
}

function formatClockTime(secondsInDay) {
  const total = ((Math.floor(secondsInDay) % 86400) + 86400) % 86400;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = value => value.toString().padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
}

function getStoredStatsVisibility() {
  try {
    const stored = localStorage.getItem(STATS_STORAGE_KEY);
    return stored === null ? true : stored === 'true';
  } catch (e) {
    return true;
  }
}

function getDefaultMapStyle() {
  try {
    const stored = localStorage.getItem(MAP_STYLE_STORAGE_KEY);
    if (MAP_STYLES.some(style => style.value === stored)) {
      return stored;
    }
  } catch (e) { /* ignore */ }

  return MapProviderService.getCesiumIonToken() ? 'satellite' : 'topo';
}

function isFullscreenSupported() {
  return typeof document !== 'undefined' && Boolean(
    document.fullscreenEnabled || document.webkitFullscreenEnabled
  );
}


export default class CesiumFlightMap extends React.Component {
  constructor() {
    super();
    this.state = {
      status: 'loading',
      errorMessage: null,
      isPlaying: false,
      multiplier: 2,
      colorMode: 'speed',
      sceneMode: '3d',
      follow: false,
      showStats: getStoredStatsVisibility(),
      mapStyle: getDefaultMapStyle(),
      isFullscreen: false,
      elapsedSeconds: 0
    };

    this.mapEl = null;
    this.mapRootEl = null;
    this.map = null;
    this.statsFlightPoints = null;
    this.statsSpeedValues = [];
    this.statsGroundSpeedValues = [];
    this.statsLiftValues = [];
    this.setMapRef = this.setMapRef.bind(this);
    this.setMapRootRef = this.setMapRootRef.bind(this);
    this.handleTick = this.handleTick.bind(this);
    this.handleTogglePlay = this.handleTogglePlay.bind(this);
    this.handleRestart = this.handleRestart.bind(this);
    this.handleMultiplierChange = this.handleMultiplierChange.bind(this);
    this.handleColorModeChange = this.handleColorModeChange.bind(this);
    this.handleSceneModeChange = this.handleSceneModeChange.bind(this);
    this.handleFollowChange = this.handleFollowChange.bind(this);
    this.handleStatsChange = this.handleStatsChange.bind(this);
    this.handleMapStyleChange = this.handleMapStyleChange.bind(this);
    this.handleFullscreenToggle = this.handleFullscreenToggle.bind(this);
    this.handleFullscreenChange = this.handleFullscreenChange.bind(this);
    this.handleOpenWindow = this.handleOpenWindow.bind(this);
    this.handleUse2dMap = this.handleUse2dMap.bind(this);
  }

  componentDidMount() {
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange);

    CesiumFacade.createPromise()
      .then(Cesium => {
        if (!this.mapEl) {
          return;
        }
        this.map = new CesiumMap(Cesium);
        this.map.create(this.mapEl, {
          onTick: this.handleTick,
          mapStyle: this.state.mapStyle
        });
        this.map.setMultiplier(this.state.multiplier);
        this.updateTrack();
        this.seekToHighlightedIndex();
        this.setState({ status: 'ready', errorMessage: null });
      })
      .catch(error => {
        this.setState({ status: 'error', errorMessage: error.message });
      });
  }

  componentDidUpdate(prevProps) {
    if (!this.map) {
      return;
    }

    if (prevProps.flightPoints !== this.props.flightPoints) {
      this.updateTrack();
      this.seekToHighlightedIndex();
    }

    if (prevProps.highlightedIndex !== this.props.highlightedIndex) {
      this.seekToHighlightedIndex();
    }
  }

  componentWillUnmount() {
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange);

    if (this.map) {
      this.map.destroy();
      this.map = null;
    }
  }

  handleTick(elapsedSeconds) {
    if (!this.map) {
      return;
    }
    const wholeSeconds = Math.floor(elapsedSeconds);
    const isPlaying = this.map.isPlaying();
    if (wholeSeconds === this.state.elapsedSeconds && isPlaying === this.state.isPlaying) {
      return;
    }
    this.setState({ elapsedSeconds: wholeSeconds, isPlaying });
  }

  handleTogglePlay() {
    if (!this.map) {
      return;
    }
    if (this.map.isPlaying()) {
      this.map.pause();
    } else {
      this.map.play();
    }
    this.setState({ isPlaying: this.map.isPlaying() });
  }

  handleRestart() {
    if (!this.map) {
      return;
    }
    this.map.restart();
    this.setState({ isPlaying: true });
  }

  handleMultiplierChange(event) {
    const multiplier = Number(event.target.value);
    if (this.map) {
      this.map.setMultiplier(multiplier);
    }
    this.setState({ multiplier });
  }

  handleColorModeChange(event) {
    const colorMode = event.target.value;
    if (this.map) {
      this.map.setTrackColors({
        values: TrackVisualizationService.getColoringValues(colorMode, this.props.flightPoints),
        stops: TrackVisualizationService.getColorStops(colorMode)
      });
    }
    this.setState({ colorMode });
  }

  handleSceneModeChange(event) {
    const sceneMode = event.target.value;
    if (this.map) {
      this.map.setSceneMode(sceneMode);
    }
    this.setState({ sceneMode });
  }

  handleFollowChange(event) {
    const follow = event.target.checked;
    if (this.map) {
      this.map.setFollow(follow);
    }
    this.setState({ follow });
  }

  handleStatsChange(event) {
    const showStats = event.target.checked;
    try {
      localStorage.setItem(STATS_STORAGE_KEY, String(showStats));
    } catch (e) { /* ignore */ }
    this.setState({ showStats });
  }

  handleMapStyleChange(event) {
    const mapStyle = event.target.value;
    try {
      localStorage.setItem(MAP_STYLE_STORAGE_KEY, mapStyle);
    } catch (e) { /* ignore */ }

    if (this.map) {
      this.map.setMapStyle(mapStyle);
    }
    this.setState({ mapStyle });
  }

  handleFullscreenToggle() {
    const element = this.mapRootEl;
    if (!element) {
      return;
    }

    const isFullscreen = document.fullscreenElement === element ||
      document.webkitFullscreenElement === element;

    if (isFullscreen) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        const promise = exit.call(document);
        if (promise && promise.catch) {
          promise.catch(() => {});
        }
      }
      return;
    }

    const request = element.requestFullscreen || element.webkitRequestFullscreen;
    if (request) {
      const promise = request.call(element);
      if (promise && promise.catch) {
        promise.catch(() => {});
      }
    }
  }

  handleFullscreenChange() {
    const isFullscreen = document.fullscreenElement === this.mapRootEl ||
      document.webkitFullscreenElement === this.mapRootEl;

    this.setState({ isFullscreen });

    if (this.map) {
      this.map.resize();
      // The browser finishes the layout after the fullscreen event.
      setTimeout(() => {
        if (this.map) {
          this.map.resize();
        }
      }, 150);
    }
  }

  handleOpenWindow() {
    const path = window.location.pathname.replace(/\/+$/, '');
    const url = path.endsWith('/replay') ? path : `${path}/replay`;
    const replayWindow = window.open(
      url,
      'koifly-flight-replay',
      'popup=yes,width=1280,height=900,noopener'
    );

    if (replayWindow) {
      replayWindow.focus();
    }
  }

  handleUse2dMap() {
    if (this.props.onUnavailable) {
      this.props.onUnavailable();
    }
  }

  setMapRef(el) {
    this.mapEl = el;
  }

  setMapRootRef(el) {
    this.mapRootEl = el;
  }

  getColorData() {
    return {
      values: TrackVisualizationService.getColoringValues(this.state.colorMode, this.props.flightPoints),
      stops: TrackVisualizationService.getColorStops(this.state.colorMode)
    };
  }

  updateTrack() {
    this.map.setTrack(this.props.flightPoints, this.getColorData());
    this.map.setSceneMode(this.state.sceneMode);
    this.setState({ elapsedSeconds: 0, isPlaying: false });
  }

  /**
   * Jumps the replay to the chart-selected point and reveals the track before it.
   * Playback then continues from this position.
   */
  seekToHighlightedIndex() {
    const { highlightedIndex, flightPoints } = this.props;
    if (!this.map || highlightedIndex === null || highlightedIndex === undefined) {
      return;
    }
    this.map.seekToIndex(highlightedIndex);
    const point = flightPoints[highlightedIndex];
    this.setState({
      isPlaying: false,
      elapsedSeconds: point ? Math.floor(point.airtimeInSeconds) : 0
    });
  }

  ensureStatsValues() {
    const flightPoints = this.props.flightPoints;
    if (this.statsFlightPoints === flightPoints) {
      return;
    }
    this.statsFlightPoints = flightPoints;
    this.statsSpeedValues = TrackVisualizationService.getSpeedValues(flightPoints);
    this.statsGroundSpeedValues = TrackVisualizationService.getSmoothedValues(
      this.statsSpeedValues,
      GROUND_SPEED_SMOOTHING
    );
    this.statsLiftValues = TrackVisualizationService.getLiftValues(flightPoints);
  }

  getStatsRows() {
    const flightPoints = this.props.flightPoints;
    if (!flightPoints || !flightPoints.length) {
      return null;
    }

    this.ensureStatsValues();

    const index = TrackVisualizationService.getPointIndex(flightPoints, this.state.elapsedSeconds);
    const point = flightPoints[index];
    const nextPoint = flightPoints[Math.min(index + 5, flightPoints.length - 1)];
    const pilot = dataService.store.pilot || {};
    const altitudeUnit = pilot.altitudeUnit || 'meters';
    const distanceUnit = pilot.distanceUnit || 'kilometers';
    const speedUnit = TrackVisualizationService.getSpeedUnitLabel(distanceUnit);
    const liftUnit = TrackVisualizationService.getLiftUnitLabel(altitudeUnit);

    const speed = TrackVisualizationService.getSpeedInPilotUnits(
      this.statsSpeedValues[index] || 0,
      distanceUnit
    );
    const groundSpeed = TrackVisualizationService.getSpeedInPilotUnits(
      this.statsGroundSpeedValues[index] || 0,
      distanceUnit
    );
    const lift = TrackVisualizationService.getLiftInPilotUnits(
      this.statsLiftValues[index] || 0,
      altitudeUnit
    );
    const liftDigits = liftUnit === 'm/s' ? 1 : 0;
    const liftText = `${lift > 0 ? '+' : ''}${lift.toFixed(liftDigits)} ${liftUnit}`;

    const bearingDegrees = (
      TrackVisualizationService.getBearingRadians(point, nextPoint) * 180 / Math.PI +
      360
    ) % 360;

    const hasGpsAltitude = point.gpsAltitude !== null && point.gpsAltitude !== undefined;
    const altitudeMeters = hasGpsAltitude ? point.gpsAltitude : point.altitude;
    const altitude = Math.round(Altitude.getAltitudeInGivenUnits(altitudeMeters, altitudeUnit));
    const altitudeUnitShort = Altitude.altitudeUnitsShort[altitudeUnit] || 'm';
    const altitudeLabel = hasGpsAltitude ? 'GPS altitude' : 'Altitude';

    const terrainElevation = terrainProfileService.getElevationAt(
      this.props.terrainProfile,
      point.airtimeInSeconds
    );
    let agl = null;
    let terrain = null;
    if (terrainElevation !== null) {
      agl = Math.max(0, Math.round(
        Altitude.getAltitudeInGivenUnits(altitudeMeters - terrainElevation, altitudeUnit)
      ));
      terrain = Math.round(Altitude.getAltitudeInGivenUnits(terrainElevation, altitudeUnit));
    }

    const localTime = this.props.flightTime
      ? formatClockTime(this.parseFlightTime(this.props.flightTime) + point.airtimeInSeconds)
      : null;

    const rows = [
      {
        label: localTime ? 'Local time' : 'Time (UTC)',
        value: localTime || formatClockTime(point.timeInSeconds)
      },
      { label: 'Speed', value: `${Math.round(speed)} ${speedUnit}` },
      { label: 'Ground speed', value: `${Math.round(groundSpeed)} ${speedUnit}` },
      { label: 'Climb / sink', value: liftText },
      {
        label: 'Bearing',
        value: `${Math.round(bearingDegrees)}° (${TrackVisualizationService.getCardinalDirection(bearingDegrees)})`
      },
      { label: 'Position', value: `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` },
      { label: altitudeLabel, value: `${altitude} ${altitudeUnitShort}` }
    ];

    if (agl !== null) {
      rows.push({ label: 'Height AGL', value: `${agl} ${altitudeUnitShort}` });
      rows.push({ label: 'Terrain', value: `${terrain} ${altitudeUnitShort}` });
    }

    return rows;
  }

  parseFlightTime(flightTime) {
    const parts = String(flightTime).split(':');
    const hours = parseInt(parts[0], 10) || 0;
    const minutes = parseInt(parts[1], 10) || 0;
    const seconds = parseInt(parts[2], 10) || 0;
    return hours * 3600 + minutes * 60 + seconds;
  }

  renderLegend() {
    const pilot = dataService.store.pilot || {};
    const legend = TrackVisualizationService.getLegend(this.state.colorMode, {
      altitudeUnit: pilot.altitudeUnit,
      distanceUnit: pilot.distanceUnit
    });

    return (
      <div className='cesium-map-legend'>
        <div className='cesium-map-legend-title'>{legend.title}</div>
        <div className='cesium-map-legend-gradient' style={{ backgroundImage: legend.gradient }}/>
        <div className='cesium-map-legend-labels'>
          <span>{legend.minText}</span>
          <span>{legend.maxText}</span>
        </div>
      </div>
    );
  }

  renderStats() {
    const rows = this.getStatsRows();
    if (!rows) {
      return null;
    }

    return (
      <div className='cesium-map-stats'>
        {rows.map(row => (
          <div className='cesium-map-stats-row' key={row.label}>
            <span className='cesium-map-stats-label'>{row.label}</span>
            <span className='cesium-map-stats-value'>{row.value}</span>
          </div>
        ))}
      </div>
    );
  }

  renderControls() {
    return (
      <div className='cesium-map-controls'>
        <button className='cesium-map-control' type='button' onClick={this.handleTogglePlay}>
          {this.state.isPlaying ? 'Pause' : 'Play'}
        </button>
        <button className='cesium-map-control' type='button' onClick={this.handleRestart}>
          Restart
        </button>
        {isFullscreenSupported() && (
          <button className='cesium-map-control' type='button' onClick={this.handleFullscreenToggle}>
            {this.state.isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
        )}
        <span className='cesium-map-time'>{formatElapsedTime(this.state.elapsedSeconds)}</span>

        <select
          className='cesium-map-select'
          value={this.state.multiplier}
          onChange={this.handleMultiplierChange}
        >
          {SPEED_MULTIPLIERS.map(multiplier => (
            <option key={multiplier} value={multiplier}>{multiplier}x</option>
          ))}
        </select>

        <select
          className='cesium-map-select'
          value={this.state.colorMode}
          onChange={this.handleColorModeChange}
        >
          {COLOR_MODES.map(mode => (
            <option key={mode.value} value={mode.value}>{mode.text}</option>
          ))}
        </select>

        <select
          className='cesium-map-select'
          value={this.state.sceneMode}
          onChange={this.handleSceneModeChange}
        >
          {SCENE_MODES.map(mode => (
            <option key={mode.value} value={mode.value}>{mode.text}</option>
          ))}
        </select>

        <select
          className='cesium-map-select'
          title='Map style'
          value={this.state.mapStyle}
          onChange={this.handleMapStyleChange}
        >
          {MAP_STYLES.map(style => (
            <option key={style.value} value={style.value}>{style.text}</option>
          ))}
        </select>

        <label className='cesium-map-toggle'>
          <input type='checkbox' checked={this.state.follow} onChange={this.handleFollowChange}/>
          Follow
        </label>
        <label className='cesium-map-toggle'>
          <input type='checkbox' checked={this.state.showStats} onChange={this.handleStatsChange}/>
          Stats
        </label>
        {this.props.isPopoutEnabled && !this.state.isFullscreen && (
          <button className='cesium-map-control' type='button' onClick={this.handleOpenWindow}>
            New window
          </button>
        )}
      </div>
    );
  }

  renderStatusOverlay() {
    if (this.state.status === 'ready') {
      return null;
    }

    if (this.state.status === 'error') {
      return (
        <div className='cesium-map-overlay'>
          <div className='cesium-map-overlay-message'>
            3D map is unavailable: {this.state.errorMessage}
          </div>
          <button className='cesium-map-control' type='button' onClick={this.handleUse2dMap}>
            Use 2D map
          </button>
        </div>
      );
    }

    return (
      <div className='cesium-map-overlay'>
        <div className='cesium-map-overlay-message'>Loading 3D map...</div>
      </div>
    );
  }

  render() {
    return (
      <div className='cesium-flight-map' ref={this.setMapRootRef}>
        <div className='map-container cesium-map-container' ref={this.setMapRef}/>
        {this.renderStatusOverlay()}
        {this.state.status === 'ready' && this.renderControls()}
        {this.state.status === 'ready' && this.renderLegend()}
        {this.state.status === 'ready' && this.state.showStats && this.renderStats()}
      </div>
    );
  }
}


CesiumFlightMap.defaultProps = {
  flightTime: null,
  highlightedIndex: null,
  isPopoutEnabled: true,
  terrainProfile: null
};

CesiumFlightMap.propTypes = {
  flightPoints: arrayOf(object).isRequired,
  flightTime: string,
  highlightedIndex: number,
  onUnavailable: func,
  isPopoutEnabled: bool,
  terrainProfile: object
};
