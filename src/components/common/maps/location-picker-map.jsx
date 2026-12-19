import React from 'react';
import { func, number, object, oneOfType, string } from 'prop-types';
import MapFacade from '../../../utils/map-facade';
import mapConstants from '../../../constants/map-constants';

require('./location-picker-map.less');


function parseCoordinate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}


function getPosition(lat, lng) {
  const latValue = parseCoordinate(lat);
  const lngValue = parseCoordinate(lng);
  if (latValue === null || lngValue === null ||
    latValue < -90 || latValue > 90 ||
    lngValue < -180 || lngValue > 180
  ) {
    return null;
  }
  return { lat: latValue, lng: lngValue };
}


function roundCoordinate(value) {
  return Math.round(value * 1000000) / 1000000;
}


/**
 * Small click/drag map picker used by the media edit dialog.
 * Initial center: current GPS point, otherwise flight start, otherwise map default.
 */
export default class LocationPickerMap extends React.Component {
  constructor() {
    super();
    this.state = { mapError: null };
    this.mapEl = null;
    this.mapFacade = null;
    this.unmounted = false;
    this.skipNextRecenter = false;

    this.setMapRef = this.setMapRef.bind(this);
    this.handleMapChange = this.handleMapChange.bind(this);
    this.handleCenterOnStart = this.handleCenterOnStart.bind(this);
  }

  componentDidMount() {
    this.unmounted = false;
    MapFacade.createPromise()
      .then(mapFacade => {
        if (this.unmounted || !this.mapEl) {
          return;
        }
        this.mapFacade = mapFacade;
        const position = this.getPosition();
        const startCenter = this.getStartCenter();
        const center = position || startCenter || mapConstants.CENTER.region;
        const zoomLevel = position || startCenter
          ? mapConstants.ZOOM_LEVEL.track
          : mapConstants.ZOOM_LEVEL.region;

        mapFacade.createMap(this.mapEl, center, zoomLevel);
        mapFacade.createLocationPicker(this.props.markerId, position, this.handleMapChange);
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
    if (!this.mapFacade) {
      return;
    }
    if (prevProps.lat === this.props.lat && prevProps.lng === this.props.lng) {
      return;
    }
    const previousPosition = getPosition(prevProps.lat, prevProps.lng);
    const nextPosition = getPosition(this.props.lat, this.props.lng);
    if (previousPosition && nextPosition &&
      previousPosition.lat === nextPosition.lat &&
      previousPosition.lng === nextPosition.lng
    ) {
      return;
    }
    if (this.mapFacade.movePickerMarker) {
      this.mapFacade.movePickerMarker(nextPosition);
    }
    const skipRecenter = this.skipNextRecenter;
    this.skipNextRecenter = false;
    if (nextPosition && !skipRecenter && this.mapFacade.recenterMap) {
      this.mapFacade.recenterMap(nextPosition, mapConstants.ZOOM_LEVEL.track);
    }
  }

  componentWillUnmount() {
    this.unmounted = true;
    if (this.mapFacade && this.mapFacade.destroyMap) {
      this.mapFacade.destroyMap();
    }
    this.mapFacade = null;
  }

  handleMapChange(coords) {
    if (!coords) {
      return;
    }
    this.skipNextRecenter = true;
    this.props.onChange({
      lat: roundCoordinate(coords.lat),
      lng: roundCoordinate(coords.lng)
    });
  }

  handleCenterOnStart() {
    const startCenter = this.getStartCenter();
    if (startCenter && this.mapFacade && this.mapFacade.recenterMap) {
      this.mapFacade.recenterMap(startCenter, mapConstants.ZOOM_LEVEL.track);
    }
  }

  getPosition() {
    return getPosition(this.props.lat, this.props.lng);
  }

  getStartCenter() {
    const start = this.props.startCenter;
    if (!start) {
      return null;
    }
    return getPosition(start.lat, start.lng);
  }

  setMapRef(element) {
    this.mapEl = element;
  }

  render() {
    const startCenter = this.getStartCenter();
    const { mapError } = this.state;

    return (
      <div className='location-picker-map-wrapper'>
        {mapError ? (
          <div className='location-picker-map-error'>
            Map picker unavailable: {mapError}
          </div>
        ) : (
          <div className='map-container location-picker-map' ref={this.setMapRef}/>
        )}
        {startCenter && !mapError && (
          <button
            type='button'
            className='location-picker-center-start'
            title='Center map on flight start point'
            onClick={this.handleCenterOnStart}
          >
            Center on start
          </button>
        )}
      </div>
    );
  }
}


LocationPickerMap.defaultProps = {
  lat: null,
  lng: null,
  markerId: 0,
  onChange: null,
  startCenter: null
};

LocationPickerMap.propTypes = {
  lat: oneOfType([number, string]),
  lng: oneOfType([number, string]),
  markerId: oneOfType([number, string]),
  onChange: func,
  startCenter: object
};
