import React from 'react';
import { func, number, string } from 'prop-types';
import { coordinatesPropType } from '../../../constants/prop-types';
import Altitude from '../../../utils/altitude';
import escape from 'lodash.escape';
import mapConstants from '../../../constants/map-constants';
import MapFacade from '../../../utils/map-facade';

require('./map.less');


export default class InteractiveMap extends React.Component {
  constructor() {
    super();
    this.mapEl = null;
    this.mapFacade = null;
    this.unmounted = false;
    this.cleanupTimer = null;
    this.state = { mapError: null };
    this.setMapRef = this.setMapRef.bind(this);
    this.changeInfowindowContent = this.changeInfowindowContent.bind(this);
  }

  componentDidMount() {
    this.unmounted = false;
    MapFacade.createPromise()
      .then(mapInstance => {
        if (this.unmounted || !this.mapEl) {
          return;
        }
        this.mapFacade = mapInstance;
        this.createMap(mapInstance);
      })
      .catch(error => {
        if (!this.unmounted) {
          this.setState({
            mapError: error && error.message ? error.message : 'Map is unavailable.'
          });
        }
      });
  }

  shouldComponentUpdate(nextProps, nextState) {
    return nextState.mapError !== this.state.mapError;
  }

  componentWillUnmount() {
    this.unmounted = true;
    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.mapFacade && this.mapFacade.destroyMap) {
      this.mapFacade.destroyMap();
    }
    this.mapFacade = null;
    this.mapEl = null;
  }

  setMapRef(el) {
    this.mapEl = el;
  }

  createMap(mapInstance) {
    mapInstance.createMap(this.mapEl, this.props.center, this.props.zoomLevel);
    mapInstance.createMarker(this.props.markerId, this.props.markerPosition, true, this.changeInfowindowContent);
    mapInstance.createInfowindow(this.props.markerId, '');
    mapInstance.bindMarkerAndInfowindow(this.props.markerId);
    mapInstance.addSearchBarControl(this.props.markerId, this.changeInfowindowContent);

    if (this.props.markerPosition !== mapConstants.OUT_OF_MAP_COORDINATES) {
      mapInstance
        .getPositionInfoPromise(this.props.markerPosition)
        .then(positionInfo => {
          if (!this.unmounted) {
            this.changeInfowindowContent(positionInfo, mapInstance);
          }
        });
    }
  }

  changeInfowindowContent(positionInfo, mapInstance) {
    // Format infowindow content
    const location = positionInfo.address;
    const coordinates = positionInfo.coordinates;
    let altitude = positionInfo.elevation;
    if (altitude !== mapConstants.UNKNOWN_ELEVATION) {
      // Convert to user altitude unit as Google map returns elevation in meters
      altitude = Altitude.getAltitudeInPilotUnits(parseFloat(altitude));
    }
    const infowindowContentHtml = this.composeInfowindowMessage(location, altitude, coordinates);

    mapInstance.setInfowindowContent(this.props.markerId, infowindowContentHtml);
    mapInstance.openInfowindow(this.props.markerId);

    // Wait for map instance to render changes into the DOM.
    this.cleanupTimer = setTimeout(() => {
      this.cleanupTimer = null;
      if (this.unmounted) {
        return;
      }
      const applyButton = document.getElementById('apply_google_data');
      const closeButton = document.getElementById('close_map');
      if (applyButton) {
        applyButton.addEventListener('click', () => {
          this.applyGoogleData(location, positionInfo.elevation, coordinates);
        });
      }
      if (closeButton) {
        closeButton.addEventListener('click', () => {
          this.props.onMapClose();
        });
      }
    }, 0);
  }

  composeInfowindowMessage(location, altitude, coordinates) {
    // Mark checkbox as checked if related form field is empty
    // Checked values will then be transferred to the fields
    // Disable checkbox if no google results for it
    const isLocationChecked = !this.props.location;
    const isUnknownLocation = (location === mapConstants.UNKNOWN_ADDRESS);
    const isAltitudeChecked = !this.props.launchAltitude;
    const isUnknownElevation = (altitude === mapConstants.UNKNOWN_ELEVATION);
    const altitudeUnit = (altitude !== 'unknown elevation') ? (' ' + Altitude.getUserAltitudeUnit()) : '';

    return `
      <div class="infowindow">
        <div>
          <input
            id="location_checkbox"
            type="checkbox"
            ${isLocationChecked && !isUnknownLocation ? 'checked' : ''}
            ${isUnknownLocation ? 'disabled' : ''}
            style="display:inline;width:12px;"
          >
          <label for="location_checkbox">${escape(location)}</label>
        </div>
        <div>
          <input
            id="launchAltitude_checkbox"
            type="checkbox"
            ${isAltitudeChecked && !isUnknownElevation ? 'checked' : ''}
            ${isUnknownElevation ? 'disabled' : ''}
            style="display:inline;width:12px;"
          >
          <label for="launchAltitude_checkbox">
            ${escape(altitude + ' ' + altitudeUnit)}
          </label>
        </div>
        <div>
          <input type="checkbox" style="display:inline;width:12px;" checked disabled>
          ${escape(coordinates)}
        </div>
        <button id="apply_google_data" type="button" class="infowindow-button">Apply</button>
        <button id="close_map" type="button" class="infowindow-button">Close Map</button>
      </div>
    `;
  }

  applyGoogleData(location, elevation, coordinates) {
    // If transferring address
    if (document.getElementById('location_checkbox').checked) {
      this.props.onDataApply('location', location);
    }
    // If transferring elevation
    if (document.getElementById('launchAltitude_checkbox').checked) {
      // Convert elevation into units that user chose in the form
      const altitudeUnit = this.props.altitudeUnit;
      const launchAltitude = Altitude.getAltitudeInGivenUnits(parseFloat(elevation), altitudeUnit).toString();
      this.props.onDataApply('launchAltitude', launchAltitude);
    }
    // Coordinates transfers anyway
    this.props.onDataApply('coordinates', coordinates);
    this.props.onMapClose();
  }

  render() {
    return (
      <div className='interactive-wrapper'>
        {this.state.mapError
          ? <div className='map-container x-full-screen'><div className='map-error'>{this.state.mapError}</div></div>
          : <div className='map-container x-full-screen' ref={this.setMapRef}/>}
        <div className='dimmer' onClick={this.props.onMapClose}/>
      </div>
    );
  }
}


InteractiveMap.defaultProps = {
  markerId: 0,
  center: mapConstants.CENTER.region,
  zoomLevel: mapConstants.ZOOM_LEVEL.region,
  markerPosition: mapConstants.OUT_OF_MAP_COORDINATES,
  location: '',
  launchAltitude: '',
  altitudeUnit: 'meters'
};

InteractiveMap.propTypes = {
  markerId: number,
  center: coordinatesPropType,
  zoomLevel: number,
  markerPosition: coordinatesPropType,
  location: string,
  launchAltitude: string,
  altitudeUnit: string,
  onDataApply: func.isRequired,
  onMapClose: func.isRequired
};
