import React from 'react';
import { arrayOf, func, number, object } from 'prop-types';
import CesiumFacade, { CesiumMap } from '../../../utils/cesium-facade';
import dataService from '../../../services/data-service';
import TrackVisualizationService from '../../../services/track-visualization-service';

require('./cesium-flight-map.less');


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


function formatElapsedTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = value => value.toString().padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`;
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
      elapsedSeconds: 0
    };

    this.mapEl = null;
    this.map = null;
    this.setMapRef = this.setMapRef.bind(this);
    this.handleTick = this.handleTick.bind(this);
    this.handleTogglePlay = this.handleTogglePlay.bind(this);
    this.handleRestart = this.handleRestart.bind(this);
    this.handleMultiplierChange = this.handleMultiplierChange.bind(this);
    this.handleColorModeChange = this.handleColorModeChange.bind(this);
    this.handleSceneModeChange = this.handleSceneModeChange.bind(this);
    this.handleFollowChange = this.handleFollowChange.bind(this);
    this.handleUse2dMap = this.handleUse2dMap.bind(this);
  }

  componentDidMount() {
    CesiumFacade.createPromise()
      .then(Cesium => {
        if (!this.mapEl) {
          return;
        }
        this.map = new CesiumMap(Cesium);
        this.map.create(this.mapEl, { onTick: this.handleTick });
        this.map.setMultiplier(this.state.multiplier);
        this.updateTrack();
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
    }

    if (prevProps.highlightedIndex !== this.props.highlightedIndex) {
      this.updateHoverPoint();
    }
  }

  componentWillUnmount() {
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

  handleUse2dMap() {
    if (this.props.onUnavailable) {
      this.props.onUnavailable();
    }
  }

  setMapRef(el) {
    this.mapEl = el;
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
    this.updateHoverPoint();
    this.setState({ elapsedSeconds: 0, isPlaying: false });
  }

  updateHoverPoint() {
    const { highlightedIndex, flightPoints } = this.props;
    if (highlightedIndex === null || highlightedIndex === undefined) {
      this.map.setHoverPoint(null);
      return;
    }
    const point = flightPoints[highlightedIndex];
    this.map.setHoverPoint(point ? { lat: point.lat, lng: point.lng, altitude: point.altitude } : null);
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

  renderControls() {
    return (
      <div className='cesium-map-controls'>
        <button className='cesium-map-control' type='button' onClick={this.handleTogglePlay}>
          {this.state.isPlaying ? 'Pause' : 'Play'}
        </button>
        <button className='cesium-map-control' type='button' onClick={this.handleRestart}>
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
          value={this.state.sceneMode}
          onChange={this.handleSceneModeChange}
        >
          {SCENE_MODES.map(mode => (
            <option key={mode.value} value={mode.value}>{mode.text}</option>
          ))}
        </select>

        <label className='cesium-map-follow'>
          <input type='checkbox' checked={this.state.follow} onChange={this.handleFollowChange}/>
          Follow
        </label>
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
      <div className='cesium-flight-map'>
        <div className='map-container cesium-map-container' ref={this.setMapRef}/>
        {this.renderStatusOverlay()}
        {this.state.status === 'ready' && this.renderControls()}
        {this.state.status === 'ready' && this.renderLegend()}
      </div>
    );
  }
}


CesiumFlightMap.defaultProps = {
  highlightedIndex: null
};

CesiumFlightMap.propTypes = {
  flightPoints: arrayOf(object).isRequired,
  highlightedIndex: number,
  onUnavailable: func
};
