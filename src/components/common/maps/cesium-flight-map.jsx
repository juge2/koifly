import React from 'react';
import { arrayOf, bool, func, number, object, string } from 'prop-types';
import Arrow3D from './arrow-3d';
import CesiumFacade, { CesiumMap } from '../../../utils/cesium-facade';
import dataService from '../../../services/data-service';
import MapIconButton from './map-icon-button';
import { createStatsCalculator, getStatsVisibility, setStatsVisibility } from '../../../services/map-stats-service';
import MapProviderService from '../../../services/map-provider-service';
import terrainProfileService from '../../../services/terrain-profile-service';
import TrackVisualizationService from '../../../services/track-visualization-service';
import uiStateService from '../../../services/ui-state-service';

require('./cesium-flight-map.less');


const SPEED_MULTIPLIERS = [1, 2, 5, 10, 20, 50, 100];
const COLOR_MODES = [
  { value: 'lift', text: 'Climb / sink' },
  { value: 'speed', text: 'Speed' }
];
const SCENE_MODES = [
  { value: '3d', text: '3D' },
  { value: '2d', text: '2D' },
  { value: 'columbus', text: '2.5D' }
];
const MAP_STYLES = [
  { value: 'topo', text: 'Topo' },
  { value: 'satellite', text: 'Satellite' }
];

const VIEW_REPEAT_DELAY_MS = 300;
const VIEW_REPEAT_INTERVAL_MS = 80;


function formatElapsedTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = value => value.toString().padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`;
}

function getDefaultMapStyle() {
  const stored = uiStateService.getSetting('cesiumMapStyle', null);
  if (MAP_STYLES.some(style => style.value === stored)) {
    return stored;
  }

  return MapProviderService.getCesiumIonToken() ? 'satellite' : 'topo';
}

function getStoredFullTrack() {
  return Boolean(uiStateService.getSetting('cesiumFullTrack', false));
}

function getStoredShowLabels() {
  return uiStateService.getSetting('cesiumMapLabels', true) !== false;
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
      colorMode: 'lift',
      sceneMode: '3d',
      follow: false,
      showStats: getStatsVisibility(),
      mapStyle: getDefaultMapStyle(),
      showFullTrack: getStoredFullTrack(),
      showLabels: getStoredShowLabels(),
      fpv: false,
      isFullscreen: false,
      elapsedSeconds: 0,
      viewInfo: null
    };

    this.mapEl = null;
    this.mapRootEl = null;
    this.map = null;
    this.viewRepeatTimeout = null;
    this.viewRepeatInterval = null;
    this.statsFlightPoints = null;
    this.statsSpeedValues = [];
    this.statsGroundSpeedValues = [];
    this.statsCalculator = createStatsCalculator();
    this.setMapRef = this.setMapRef.bind(this);
    this.setMapRootRef = this.setMapRootRef.bind(this);
    this.handleTick = this.handleTick.bind(this);
    this.handleTogglePlay = this.handleTogglePlay.bind(this);
    this.handleRestart = this.handleRestart.bind(this);
    this.handleMultiplierChange = this.handleMultiplierChange.bind(this);
    this.handleColorModeChange = this.handleColorModeChange.bind(this);
    this.handleSceneModeChange = this.handleSceneModeChange.bind(this);
    this.handleFollowChange = this.handleFollowChange.bind(this);
    this.handleToggleStats = this.handleToggleStats.bind(this);
    this.handleFullTrackToggle = this.handleFullTrackToggle.bind(this);
    this.handleLabelsChange = this.handleLabelsChange.bind(this);
    this.handleFpvToggle = this.handleFpvToggle.bind(this);
    this.handleFpvRecenter = this.handleFpvRecenter.bind(this);
    this.handleLookButton = this.handleLookButton.bind(this);
    this.handleMoveButton = this.handleMoveButton.bind(this);
    this.stopViewRepeat = this.stopViewRepeat.bind(this);
    this.handleRecenterView = this.handleRecenterView.bind(this);
    this.handleViewChange = this.handleViewChange.bind(this);
    this.handleMapStyleChange = this.handleMapStyleChange.bind(this);
    this.handleFullscreenToggle = this.handleFullscreenToggle.bind(this);
    this.handleFullscreenChange = this.handleFullscreenChange.bind(this);
    this.handleOpenWindow = this.handleOpenWindow.bind(this);
    this.handleUse2dMap = this.handleUse2dMap.bind(this);
    this.handleNoteClick = this.handleNoteClick.bind(this);
    this.handleMediaClick = this.handleMediaClick.bind(this);
    this.handleMapResetView = this.handleMapResetView.bind(this);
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
        this.map.onResetView = () => this.handleMapResetView();
        this.map.create(this.mapEl, {
          onTick: this.handleTick,
          onViewChange: this.handleViewChange,
          mapStyle: this.state.mapStyle,
          showLabels: this.state.showLabels
        });
        this.map.setMultiplier(this.state.multiplier);
        this.map.setFullTrack(this.state.showFullTrack);
        this.map.setNoteClickHandler(this.handleNoteClick);
        this.map.setMediaClickHandler(this.handleMediaClick);
        this.updateTrack();
        this.updateNotes();
        this.updateMedia();
        this.seekToHighlightedIndex();
        this.applyTrackRange();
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
      this.updateNotes();
      this.seekToHighlightedIndex();
    }

    if (prevProps.terrainProfile !== this.props.terrainProfile) {
      this.updateTerrainElevations();
    }

    if (prevProps.highlightedIndex !== this.props.highlightedIndex) {
      this.seekToHighlightedIndex();
    }

    if (prevProps.notePoints !== this.props.notePoints ||
      prevProps.areNotePointsVisible !== this.props.areNotePointsVisible
    ) {
      this.updateNotes();
    }

    if (prevProps.mediaPoints !== this.props.mediaPoints ||
      prevProps.areMediaPointsVisible !== this.props.areMediaPointsVisible
    ) {
      this.updateMedia();
    }

    if (prevProps.trackRange !== this.props.trackRange &&
      prevProps.flightPoints === this.props.flightPoints
    ) {
      this.applyTrackRange();
    }
  }

  componentWillUnmount() {
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    this.stopViewRepeat();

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

  handleLabelsChange(event) {
    const showLabels = event.target.checked;
    uiStateService.setSetting('cesiumMapLabels', showLabels);
    if (this.map) {
      this.map.setMapLabels(showLabels);
    }
    this.setState({ showLabels });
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
    const updates = { sceneMode };

    if (this.map) {
      if (sceneMode !== '3d' && this.state.fpv) {
        this.map.setFpvEnabled(false);
        updates.fpv = false;
      }
      this.map.setSceneMode(sceneMode);
    }

    this.setState(updates);
  }

  handleFollowChange(event) {
    if (this.state.fpv) {
      return;
    }
    const follow = event.target.checked;
    if (this.map) {
      this.map.setFollow(follow);
    }
    this.setState({ follow });
  }

  handleToggleStats() {
    const showStats = !this.state.showStats;
    setStatsVisibility(showStats);
    this.setState({ showStats });
  }

  handleFullTrackToggle() {
    const showFullTrack = !this.state.showFullTrack;
    uiStateService.setSetting('cesiumFullTrack', showFullTrack);

    if (this.map) {
      this.map.setFullTrack(showFullTrack);
    }
    this.setState({ showFullTrack });
  }

  handleFpvToggle() {
    const fpv = !this.state.fpv;
    const updates = { fpv };

    if (fpv) {
      updates.follow = false;
      if (this.state.sceneMode !== '3d') {
        updates.sceneMode = '3d';
      }
      if (this.map) {
        this.map.setFollow(false);
      }
    }

    if (this.map) {
      this.map.setFpvEnabled(fpv);
      if (fpv) {
        this.map.focus();
      }
    }

    this.setState(updates);
  }

  handleFpvRecenter() {
    if (this.map) {
      this.map.resetFpvView();
      this.map.focus();
    }
  }

  handleLookButton(direction) {
    if (this.map) {
      this.map.look(direction);
      this.map.focus();
    }
  }

  handleMoveButton(direction) {
    if (this.map) {
      this.map.move(direction);
      this.map.focus();
    }
  }

  handleRecenterView() {
    if (this.map) {
      this.map.recenterView();
      this.map.focus();
    }
  }

  handleMapResetView() {
    if (this.props.onResetView) {
      this.props.onResetView();
    }
  }

  handleViewChange(viewInfo) {
    const previous = this.state.viewInfo;
    if (previous && viewInfo &&
      previous.bearing === viewInfo.bearing &&
      previous.flightBearing === viewInfo.flightBearing &&
      previous.lat === viewInfo.lat &&
      previous.lng === viewInfo.lng
    ) {
      return;
    }
    this.setState({ viewInfo });
  }

  handleMapStyleChange(event) {
    const mapStyle = event.target.value;
    uiStateService.setSetting('cesiumMapStyle', mapStyle);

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

    if (this.mapEl) {
      this.mapEl.style.height = isFullscreen ? '100%' : '';
      this.mapEl.style.width = isFullscreen ? '100%' : '';
    }

    this.resizeMapWithRetries();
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

  handleNoteClick(noteId) {
    if (this.props.onNoteClick) {
      this.props.onNoteClick(noteId);
    }
  }

  handleMediaClick(mediaId) {
    if (this.props.onMediaClick) {
      this.props.onMediaClick(mediaId);
    }
  }

  handleViewRepeatStart(event, action) {
    if (event && event.button !== undefined && event.button !== 0) {
      return;
    }
    if (event && event.preventDefault) {
      event.preventDefault();
    }
    this.startViewRepeat(action);
  }

  handleViewRepeatClick(event, action) {
    // Keyboard activation produces click events with detail 0.
    if (event && event.detail === 0) {
      action();
    }
  }

  applyTrackRange() {
    if (!this.map || !this.map.fitTrackRange) {
      return;
    }
    const trackRange = this.props.trackRange;
    if (trackRange) {
      this.map.fitTrackRange(trackRange.startIndex, trackRange.endIndex);
    } else {
      this.map.fitTrackRange();
    }
  }

  startViewRepeat(action) {
    this.stopViewRepeat();
    action();
    this.viewRepeatTimeout = setTimeout(() => {
      this.viewRepeatTimeout = null;
      this.viewRepeatInterval = setInterval(action, VIEW_REPEAT_INTERVAL_MS);
    }, VIEW_REPEAT_DELAY_MS);
  }

  stopViewRepeat() {
    if (this.viewRepeatTimeout) {
      clearTimeout(this.viewRepeatTimeout);
      this.viewRepeatTimeout = null;
    }
    if (this.viewRepeatInterval) {
      clearInterval(this.viewRepeatInterval);
      this.viewRepeatInterval = null;
    }
  }

  getViewRepeatHandlers(action) {
    return {
      onPointerDown: event => this.handleViewRepeatStart(event, action),
      onPointerUp: this.stopViewRepeat,
      onPointerLeave: this.stopViewRepeat,
      onPointerCancel: this.stopViewRepeat,
      onClick: event => this.handleViewRepeatClick(event, action)
    };
  }

  updateNotes() {
    if (!this.map) {
      return;
    }
    this.map.setNotes(
      this.props.notePoints || [],
      this.props.areNotePointsVisible !== false
    );
  }

  updateMedia() {
    if (!this.map) {
      return;
    }
    this.map.setMedia(
      this.props.mediaPoints || [],
      this.props.areMediaPointsVisible !== false
    );
  }

  /**
   * Moves the track to the refined terrain heights without restarting replay.
   */
  updateTerrainElevations() {
    if (!this.map || typeof this.map.setTerrainElevations !== 'function') {
      return;
    }

    this.map.setTerrainElevations(this.getTerrainElevations());
  }

  resizeMapWithRetries() {
    if (!this.map) {
      return;
    }

    this.map.resize();
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => {
        if (this.map) {
          this.map.resize();
        }
      });
    }
    // The browser finishes the fullscreen layout after the event.
    [50, 150, 350].forEach(delay => {
      setTimeout(() => {
        if (this.map) {
          this.map.resize();
        }
      }, delay);
    });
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

  /**
   * Returns the real terrain height under every flight point. The stored
   * profile may have been shifted down to hide a vario datum offset, so that
   * offset is added back for the 3D track anchoring.
   * @returns {Array<number|null>|null}
   */
  getTerrainElevations() {
    const { flightPoints, terrainProfile } = this.props;
    if (!flightPoints || !terrainProfile) {
      return null;
    }

    let profile = terrainProfile;
    if (typeof profile === 'string') {
      try {
        profile = JSON.parse(profile);
      } catch (e) {
        return null;
      }
    }

    const rawOffset = profile && Number.isFinite(profile.offset) ? profile.offset : 0;

    return flightPoints.map(point => {
      const elevation = terrainProfileService.getElevationAt(
        profile,
        point.airtimeInSeconds
      );
      return Number.isFinite(elevation) ? elevation + rawOffset : null;
    });
  }

  updateTrack() {
    this.map.setTrack(
      this.props.flightPoints,
      this.getColorData(),
      this.getTerrainElevations()
    );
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
    const flightPoints = this.props.flightPoints;
    const index = TrackVisualizationService.getPointIndex(
      flightPoints,
      this.state.elapsedSeconds
    );
    const rows = this.statsCalculator.getRows(flightPoints, index, {
      flightTime: this.props.flightTime,
      terrainProfile: this.props.terrainProfile
    });

    if (!rows) {
      return null;
    }

    return (
      <div className='cesium-map-stats map-stats'>
        {rows.map(row => (
          <div className='map-stats-row' key={row.label}>
            <span className='map-stats-label'>{row.label}</span>
            <span className='map-stats-value'>{row.value}</span>
          </div>
        ))}
      </div>
    );
  }

  renderCompass() {
    if (this.state.sceneMode !== '3d' || !this.state.viewInfo) {
      return null;
    }

    const { bearing, flightBearing, lat, lng } = this.state.viewInfo;
    const cardinal = TrackVisualizationService.getCardinalDirection(bearing);
    const flightCardinal = TrackVisualizationService.getCardinalDirection(flightBearing);
    const displayBearing = Math.round(bearing) % 360;
    const displayFlight = Math.round(flightBearing) % 360;
    const relativeFlight = ((flightBearing - bearing) % 360 + 360) % 360;

    return (
      <div className='cesium-map-compass'>
        <div className='cesium-map-compass-dial-wrap'>
          <div className='cesium-map-compass-dial'>
            <div
              className='cesium-map-compass-rose'
              style={{ transform: `rotate(${-bearing}deg)` }}
            >
              <span className='cesium-map-compass-label x-n'>N</span>
              <span className='cesium-map-compass-label x-e'>E</span>
              <span className='cesium-map-compass-label x-s'>S</span>
              <span className='cesium-map-compass-label x-w'>W</span>
            </div>
            <span
              className='cesium-map-compass-needle'
              title={`Flight bearing ${displayFlight}° (${flightCardinal})`}
              style={{ transform: `rotate(${relativeFlight}deg)` }}
            />
            <span className='cesium-map-compass-hub'/>
          </div>
        </div>
        <div className='cesium-map-compass-readout'>
          <div className='cesium-map-compass-bearing'>
            View {displayBearing}° ({cardinal})
          </div>
          <div className='cesium-map-compass-flight'>
            Flight {displayFlight}° ({flightCardinal})
          </div>
          {lat !== null && lng !== null && (
            <div className='cesium-map-compass-position'>
              {lat.toFixed(5)}, {lng.toFixed(5)}
            </div>
          )}
        </div>
      </div>
    );
  }

  renderCameraPad() {
    if (this.state.sceneMode !== '3d') {
      return null;
    }

    const isFpv = this.state.fpv;

    return (
      <div className='cesium-map-camera-pad'>
        <div className='cesium-map-camera-orb'>
          <button
            className='cesium-map-orb-arrow x-up'
            type='button'
            title='Look up (ArrowUp)'
            {...this.getViewRepeatHandlers(() => this.handleLookButton('up'))}
          >
            <Arrow3D/>
          </button>
          <button
            className='cesium-map-orb-arrow x-right'
            type='button'
            title='Look right (ArrowRight)'
            {...this.getViewRepeatHandlers(() => this.handleLookButton('right'))}
          >
            <Arrow3D/>
          </button>
          <button
            className='cesium-map-orb-arrow x-down'
            type='button'
            title='Look down (ArrowDown)'
            {...this.getViewRepeatHandlers(() => this.handleLookButton('down'))}
          >
            <Arrow3D/>
          </button>
          <button
            className='cesium-map-orb-arrow x-left'
            type='button'
            title='Look left (ArrowLeft)'
            {...this.getViewRepeatHandlers(() => this.handleLookButton('left'))}
          >
            <Arrow3D/>
          </button>
          <button
            className='cesium-map-orb-reset'
            type='button'
            title='Look forward / reset view (R)'
            onClick={this.handleRecenterView}
          >
            <span className='cesium-map-orb-sphere'/>
          </button>
        </div>
        <div className='cesium-map-camera-move'>
          {!isFpv && (
            <button
              className='cesium-map-camera-button'
              type='button'
              title='Move up (PageUp)'
              {...this.getViewRepeatHandlers(() => this.handleMoveButton('up'))}
            >
              ⇧
            </button>
          )}
          <button
            className='cesium-map-camera-button'
            type='button'
            title='Move backward (−)'
            {...this.getViewRepeatHandlers(() => this.handleMoveButton('backward'))}
          >
            −
          </button>
          <button
            className='cesium-map-camera-button'
            type='button'
            title='Move forward (+)'
            {...this.getViewRepeatHandlers(() => this.handleMoveButton('forward'))}
          >
            +
          </button>
          {!isFpv && (
            <button
              className='cesium-map-camera-button'
              type='button'
              title='Move down (PageDown)'
              {...this.getViewRepeatHandlers(() => this.handleMoveButton('down'))}
            >
              ⇩
            </button>
          )}
        </div>
      </div>
    );
  }

  renderControls() {
    return (
      <div className='cesium-map-controls'>
        <button
          className='cesium-map-control'
          type='button'
          title={this.state.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          aria-label={this.state.isPlaying ? 'Pause' : 'Play'}
          onClick={this.handleTogglePlay}
        >
          {this.state.isPlaying ? 'Pause' : 'Play'}
        </button>
        <button
          className='cesium-map-control'
          type='button'
          title='Restart (Home)'
          aria-label='Restart'
          onClick={this.handleRestart}
        >
          Restart
        </button>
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
          title='Scene: 3D globe, 2D map, or 2.5D Columbus view'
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

        <label
          className='cesium-map-toggle'
          title='Show city, road and water labels on the map'
        >
          <input
            type='checkbox'
            checked={this.state.showLabels}
            onChange={this.handleLabelsChange}
          />
          Labels
        </label>
        <label
          className='cesium-map-toggle'
          title='Follow the glider in its direction of travel'
        >
          <input
            type='checkbox'
            checked={this.state.follow}
            disabled={this.state.fpv}
            onChange={this.handleFollowChange}
          />
          Follow
        </label>
        <button
          className={`cesium-map-icon-button${this.state.showFullTrack ? ' x-active' : ''}`}
          type='button'
          title={this.state.showFullTrack ? 'Show track up to the current time' : 'Show the whole track'}
          aria-label={this.state.showFullTrack ? 'Show track up to the current time' : 'Show the whole track'}
          aria-pressed={this.state.showFullTrack}
          onClick={this.handleFullTrackToggle}
        >
          <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'
            strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'
          >
            <path d='M4 18c3-9 13-9 16 0'/>
            <circle cx='4' cy='18' r='2'/>
            <circle cx='20' cy='18' r='2'/>
          </svg>
        </button>

        <button
          className={`cesium-map-icon-button${this.state.fpv ? ' x-active' : ''}`}
          type='button'
          title={this.state.fpv
            ? 'Exit first-person view'
            : 'First-person view (drag or arrow keys to look around)'}
          aria-label={this.state.fpv ? 'Exit first-person view' : 'First-person view'}
          aria-pressed={this.state.fpv}
          onClick={this.handleFpvToggle}
        >
          <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'
            strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'
          >
            <path d='M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z'/>
            <circle cx='12' cy='12' r='3'/>
          </svg>
        </button>

        {this.state.fpv && (
          <button
            className='cesium-map-icon-button'
            type='button'
            title='Look forward again (R)'
            aria-label='Look forward again'
            onClick={this.handleFpvRecenter}
          >
            <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'
              strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'
            >
              <circle cx='12' cy='12' r='5'/>
              <path d='M12 2v4M12 18v4M2 12h4M18 12h4'/>
            </svg>
          </button>
        )}

        {this.props.isPopoutEnabled && (
          <button
            className='cesium-map-icon-button'
            type='button'
            title='Open replay in a new window'
            aria-label='Open replay in a new window'
            onClick={this.handleOpenWindow}
          >
            <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'
              strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'
            >
              <rect x='4' y='8' width='12' height='12'
                rx='1'
              />
              <path d='M10 4h10v10M20 4l-9 9'/>
            </svg>
          </button>
        )}

        {isFullscreenSupported() && (
          <button
            className='cesium-map-icon-button'
            type='button'
            title={this.state.isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label={this.state.isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={this.handleFullscreenToggle}
          >
            <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2'
              strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'
            >
              {this.state.isFullscreen
                ? <path d='M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5'/>
                : <path d='M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5'/>}
            </svg>
          </button>
        )}
      </div>
    );
  }

  renderTopLeftControls() {
    return (
      <div className='map-widget-pill'>
        {this.props.onShow2dMap && (
          <MapIconButton
            icon='/static/icons/flight-map-2d.svg'
            title='Show 2D map'
            onClick={this.props.onShow2dMap}
          />
        )}
        {this.props.notePoints && this.props.notePoints.length > 0 &&
          this.props.onToggleNotePointsVisibility && (
            <MapIconButton
              icon={this.props.areNotePointsVisible
                ? '/static/icons/flight-notes-visible.svg'
                : '/static/icons/flight-notes-hidden.svg'}
              title={this.props.areNotePointsVisible
                ? 'Hide note points on map'
                : 'Show note points on map'}
              isPressed={this.props.areNotePointsVisible}
              onClick={this.props.onToggleNotePointsVisibility}
            />
        )}
        {this.props.mediaPoints && this.props.mediaPoints.length > 0 &&
          this.props.onToggleMediaPointsVisibility && (
            <MapIconButton
              icon={this.props.areMediaPointsVisible
                ? '/static/icons/flight-media-visible.svg'
                : '/static/icons/flight-media-hidden.svg'}
              title={this.props.areMediaPointsVisible
                ? 'Hide media markers on map'
                : 'Show media markers on map'}
              isPressed={this.props.areMediaPointsVisible}
              onClick={this.props.onToggleMediaPointsVisibility}
            />
        )}
        <MapIconButton
          icon={this.state.showStats
            ? '/static/icons/flight-map-stats.svg'
            : '/static/icons/flight-map-stats-hidden.svg'}
          title={this.state.showStats ? 'Hide point stats' : 'Show point stats'}
          isPressed={this.state.showStats}
          onClick={this.handleToggleStats}
        />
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
    const className = 'cesium-flight-map' +
      (this.state.isFullscreen ? ' x-fullscreen' : '');

    return (
      <div className={className} ref={this.setMapRootRef} tabIndex={0}>
        <div className='map-container cesium-map-container' ref={this.setMapRef}/>
        {this.renderStatusOverlay()}
        {this.state.status === 'ready' && (
          <div className='cesium-map-top-left'>
            {this.renderTopLeftControls()}
          </div>
        )}
        {this.state.status === 'ready' && (
          <div className='cesium-map-top-right'>
            {this.renderCompass()}
            {this.renderLegend()}
          </div>
        )}
        {this.state.status === 'ready' && (
          <div className='cesium-map-bottom'>
            {this.renderCameraPad()}
            <div className='cesium-map-bottom-controls'>
              {this.renderControls()}
            </div>
            {this.state.showStats && this.renderStats()}
          </div>
        )}
      </div>
    );
  }
}


CesiumFlightMap.defaultProps = {
  areMediaPointsVisible: true,
  areNotePointsVisible: true,
  flightTime: null,
  highlightedIndex: null,
  isPopoutEnabled: true,
  mediaPoints: [],
  notePoints: [],
  onMediaClick: null,
  onNoteClick: null,
  onResetView: null,
  onShow2dMap: null,
  onToggleMediaPointsVisibility: null,
  onToggleNotePointsVisibility: null,
  terrainProfile: null,
  trackRange: null
};

CesiumFlightMap.propTypes = {
  areMediaPointsVisible: bool,
  areNotePointsVisible: bool,
  flightPoints: arrayOf(object).isRequired,
  flightTime: string,
  highlightedIndex: number,
  mediaPoints: arrayOf(object),
  notePoints: arrayOf(object),
  onMediaClick: func,
  onNoteClick: func,
  onResetView: func,
  onShow2dMap: func,
  onToggleMediaPointsVisibility: func,
  onToggleNotePointsVisibility: func,
  onUnavailable: func,
  isPopoutEnabled: bool,
  terrainProfile: object,
  trackRange: object
};
