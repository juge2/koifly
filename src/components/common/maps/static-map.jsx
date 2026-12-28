import React from 'react';
import { arrayOf, bool, number, shape, string } from 'prop-types';
import { coordinatesPropType } from '../../../constants/prop-types';
import escape from 'lodash.escape';
import mapConstants from '../../../constants/map-constants';
import MapFacade from '../../../utils/map-facade';
import navigationService from '../../../services/navigation-service';

require('./map.less');


export default class StaticMap extends React.Component {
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
    return nextState.mapError !== this.state.mapError ||
      nextProps.sites !== this.props.sites ||
      nextProps.isFitToSites !== this.props.isFitToSites;
  }

  componentDidUpdate(prevProps) {
    if (!this.mapFacade) {
      return;
    }
    const sitesChanged = this.getSitesSignature(prevProps.sites) !==
      this.getSitesSignature(this.props.sites);
    const fitChanged = prevProps.isFitToSites !== this.props.isFitToSites;
    if (!sitesChanged && !fitChanged) {
      return;
    }
    this.applySites(this.mapFacade);
  }

  componentWillUnmount() {
    this.unmounted = true;
    if (this.mapFacade && this.mapFacade.destroyMap) {
      this.mapFacade.destroyMap();
    }
    this.mapFacade = null;
    this.mapEl = null;
  }

  getSitesSignature(sites) {
    return (sites || []).map(site => {
      const latLng = site && site.latLng;
      return [
        site && site.id,
        latLng && latLng.lat,
        latLng && latLng.lng,
        site && site.name,
        site && site.location,
        site && site.launchAltitude,
        site && site.coordinates
      ].join(':');
    }).join('|');
  }

  setMapRef(el) {
    this.mapEl = el;
  }

  createMap(mapInstance) {
    mapInstance.createMap(this.mapEl, this.props.center, this.props.zoomLevel);
    this.applySites(mapInstance);
  }

  applySites(mapInstance) {
    if (typeof mapInstance.clearSiteMarkers === 'function') {
      mapInstance.clearSiteMarkers();
    }

    const sites = this.props.sites || [];
    sites.forEach(site => {
      if (!site.latLng) return;

      const markerId = site.id;
      const infowindowContent = this.composeInfowindowMessage(site);
      const infowindowOnClickFunc = () => navigationService.goToSiteView(site.id);

      mapInstance.createMarker(markerId, site.latLng);
      mapInstance.createInfowindow(markerId, infowindowContent, infowindowOnClickFunc);
      mapInstance.bindMarkerAndInfowindow(markerId);
    });

    if (!this.props.isFitToSites || typeof mapInstance.fitBounds !== 'function') {
      return;
    }

    const points = sites
      .map(site => site.latLng)
      .filter(latLng => (
        latLng &&
        latLng.lat !== null && latLng.lat !== undefined &&
        latLng.lng !== null && latLng.lng !== undefined &&
        Number.isFinite(Number(latLng.lat)) &&
        Number.isFinite(Number(latLng.lng))
      ));

    if (points.length) {
      mapInstance.fitBounds(points, {
        maxZoom: mapConstants.ZOOM_LEVEL.track,
        padding: 40
      });
    } else if (typeof mapInstance.recenterMap === 'function') {
      mapInstance.recenterMap(this.props.center, this.props.zoomLevel);
    }
  }

  composeInfowindowMessage(site) {
    return `
      <div class="infowindow">
        <div class="infowindow-title" id="site-${escape(site.id)}">
          ${escape(site.name)}
        </div>
        <div>${escape(site.location)}</div>
        <div>
          ${escape(site.launchAltitude + ' ' + site.altitudeUnit)}
        </div>
        <div>${escape(site.coordinates)}</div>
      </div>
    `;
  }

  render() {
    const className = this.props.isFullScreen ? 'map-container x-full-screen' : 'map-container';

    return (
      <div className={this.props.isFullScreen ? 'static-wrapper' : null}>
        {this.state.mapError
          ? <div className={className}><div className='map-error'>{this.state.mapError}</div></div>
          : <div className={className} ref={this.setMapRef}/>}
      </div>
    );
  }
}


StaticMap.defaultProps = {
  center: mapConstants.CENTER.region,
  zoomLevel: mapConstants.ZOOM_LEVEL.region,
  sites: [],
  isFullScreen: false,
  isFitToSites: false
};

StaticMap.propTypes = {
  center: coordinatesPropType,
  zoomLevel: number,
  sites: arrayOf(shape({
    id: number.isRequired,
    name: string.isRequired,
    location: string,
    launchAltitude: number,
    altitudeUnit: string,
    coordinates: string,
    latLng: coordinatesPropType
  })),
  isFullScreen: bool,
  isFitToSites: bool
};
