import React from 'react';
import { arrayOf, bool, func, object } from 'prop-types';
import { coordinatesPropType } from '../../../constants/prop-types';
import mapConstants from '../../../constants/map-constants';
import MapFacade from '../../../utils/map-facade';

require('./map.less');


export default class TrackMap extends React.Component {
  constructor() {
    super();
    this.mapEl = null;
    this.mapFacade = null;
    this.unmounted = false;
    this.state = { mapError: null };
    this.setMapRef = this.setMapRef.bind(this);
  }

  componentDidMount() {
    this.unmounted = false;
    MapFacade.createPromise()
      .then(mapFacade => {
        if (this.unmounted || !this.mapEl) {
          return;
        }
        this.mapFacade = mapFacade;
        this.createMap();
      })
      .catch(error => {
        if (!this.unmounted) {
          this.setState({
            mapError: error && error.message ? error.message : 'Map is unavailable.'
          });
        }
      });
  }

  componentDidUpdate(prevProps) {
    const trackChanged = prevProps.trackCoords !== this.props.trackCoords;
    if (this.mapFacade && trackChanged) {
      this.mapFacade.updateFlightTrack(this.props.trackCoords);
    }

    if (!this.mapFacade) {
      return;
    }

    const xcChanged = prevProps.xcProfile !== this.props.xcProfile;
    if (xcChanged) {
      this.mapFacade.updateXcOverlay(this.props.xcProfile);
    }

    if (
      prevProps.notePoints !== this.props.notePoints ||
      prevProps.areNotePointsVisible !== this.props.areNotePointsVisible
    ) {
      this.mapFacade.updateNoteMarkers(this.getVisibleNotePoints());
    }

    if (
      prevProps.mediaPoints !== this.props.mediaPoints ||
      prevProps.areMediaPointsVisible !== this.props.areMediaPointsVisible
    ) {
      this.mapFacade.updateMediaMarkers(this.getVisibleMediaPoints());
    }

    if (
      prevProps.focusPoint !== this.props.focusPoint &&
      this.props.focusPoint &&
      this.props.focusPoint.pan
    ) {
      const coords = this.props.trackCoords && this.props.trackCoords[this.props.focusPoint.index];
      if (coords && this.mapFacade.panToTrackPoint) {
        this.mapFacade.panToTrackPoint(coords);
      }
    }

    const circlesChanged = prevProps.circles !== this.props.circles;
    const selectionChanged = prevProps.selectedThermal !== this.props.selectedThermal;
    if (trackChanged || circlesChanged || selectionChanged) {
      this.mapFacade.updateFlightOverlays(
        this.props.trackCoords,
        this.props.circles,
        this.props.selectedThermal
      );
    }

    if (selectionChanged && this.props.selectedThermal) {
      this.mapFacade.zoomToFlightTrackRange(
        this.props.selectedThermal.startIndex,
        this.props.selectedThermal.endIndex
      );
    }

    if (prevProps.trackRange !== this.props.trackRange) {
      this.applyTrackRange();
    }

    if (!this.props.markerCoords) {
      if (prevProps.markerCoords) {
        this.mapFacade.hideTrackMarker();
      }
      return;
    }

    if (
      !prevProps.markerCoords ||
      prevProps.markerCoords.lat !== this.props.markerCoords.lat ||
      prevProps.markerCoords.lng !== this.props.markerCoords.lng
    ) {
      this.mapFacade.moveTrackMarker(this.props.markerCoords);
    }
  }

  componentWillUnmount() {
    this.unmounted = true;
    if (this.mapFacade && this.mapFacade.destroyMap) {
      this.mapFacade.destroyMap();
    }
    this.mapFacade = null;
    this.mapEl = null;
  }

  setMapRef(el) {
    this.mapEl = el;
  }

  getVisibleNotePoints() {
    if (this.props.areNotePointsVisible === false) {
      return [];
    }
    return this.props.notePoints || [];
  }

  getVisibleMediaPoints() {
    if (this.props.areMediaPointsVisible === false) {
      return [];
    }
    return this.props.mediaPoints || [];
  }

  applyTrackRange() {
    if (!this.mapFacade) {
      return;
    }
    const trackRange = this.props.trackRange;
    if (trackRange) {
      if (this.mapFacade.zoomToFlightTrackRange) {
        this.mapFacade.zoomToFlightTrackRange(trackRange.startIndex, trackRange.endIndex);
      }
      return;
    }
    if (this.mapFacade.zoomToFlightTrack) {
      this.mapFacade.zoomToFlightTrack();
    }
  }

  createMap() {
    const center = this.props.trackCoords[0] || mapConstants.CENTER.region;
    this.mapFacade.createMap(this.mapEl, center, mapConstants.ZOOM_LEVEL.track);

    if (this.props.trackCoords) {
      this.mapFacade.createFlightTrack(this.props.trackCoords);
      this.mapFacade.updateFlightOverlays(
        this.props.trackCoords,
        this.props.circles,
        this.props.selectedThermal
      );
      if (this.props.trackRange) {
        this.applyTrackRange();
      }
    }
    if (this.props.markerCoords) {
      this.mapFacade.moveTrackMarker(this.props.markerCoords);
    }
    this.mapFacade.updateXcOverlay(this.props.xcProfile);
    this.mapFacade.updateNoteMarkers(this.getVisibleNotePoints());

    if (this.props.onTrackHover) {
      this.mapFacade.setTrackHoverHandler(this.props.onTrackHover);
    }
    if (this.props.onTrackClick) {
      this.mapFacade.setTrackClickHandler(this.props.onTrackClick);
    }
    if (this.props.onNoteClick) {
      this.mapFacade.setNoteClickHandler(this.props.onNoteClick);
    }
    if (this.props.onMediaClick) {
      this.mapFacade.setMediaClickHandler(this.props.onMediaClick);
    }
    this.mapFacade.updateMediaMarkers(this.getVisibleMediaPoints());
  }

  render() {
    const className = this.props.isFullScreen ? 'map-container x-full-screen' : 'map-container';

    const wrapperClassName = this.props.isFullScreen
      ? 'static-wrapper track-map-wrapper'
      : 'track-map-wrapper';

    return (
      <div className={wrapperClassName}>
        {this.state.mapError
          ? <div className={className}><div className='map-error'>{this.state.mapError}</div></div>
          : <div className={className} ref={this.setMapRef}/>}
      </div>
    );
  }
}


TrackMap.defaultProps = {
  areMediaPointsVisible: true,
  areNotePointsVisible: true,
  circles: null,
  focusPoint: null,
  isFullScreen: false,
  mediaPoints: null,
  notePoints: null,
  onMediaClick: null,
  onNoteClick: null,
  onTrackClick: null,
  onTrackHover: null,
  selectedThermal: null,
  trackRange: null,
  xcProfile: null
};

TrackMap.propTypes = {
  areMediaPointsVisible: bool,
  areNotePointsVisible: bool,
  circles: arrayOf(object),
  focusPoint: object,
  isFullScreen: bool,
  markerCoords: coordinatesPropType,
  mediaPoints: arrayOf(object),
  notePoints: arrayOf(object),
  onMediaClick: func,
  onNoteClick: func,
  onTrackClick: func,
  onTrackHover: func,
  selectedThermal: object,
  trackCoords: arrayOf(coordinatesPropType).isRequired,
  trackRange: object,
  xcProfile: object
};
