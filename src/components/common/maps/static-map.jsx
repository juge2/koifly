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
    return nextState.mapError !== this.state.mapError;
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

  createMap(mapInstance) {
    mapInstance.createMap(this.mapEl, this.props.center, this.props.zoomLevel);

    this.props.sites.forEach(site => {
      if (!site.latLng) return;

      const markerId = site.id;
      const infowindowContent = this.composeInfowindowMessage(site);
      const infowindowOnClickFunc = () => navigationService.goToSiteView(site.id);

      mapInstance.createMarker(markerId, site.latLng);
      mapInstance.createInfowindow(markerId, infowindowContent, infowindowOnClickFunc);
      mapInstance.bindMarkerAndInfowindow(markerId);
    });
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
  isFullScreen: false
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
  isFullScreen: bool
};
