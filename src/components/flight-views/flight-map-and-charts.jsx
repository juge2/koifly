import React from 'react';
import { arrayOf, func, number, object, oneOfType, string } from 'prop-types';
import CesiumFlightMap from '../common/maps/cesium-flight-map';
import dataService from '../../services/data-service';
import FlightSynchronizedCharts from './flight-synchronized-charts';
import igcService from '../../services/igc-service';
import mapConstants from '../../constants/map-constants';
import MapProviderService from '../../services/map-provider-service';
import StaticMap from '../common/maps/static-map';
import SiteModel from '../../models/site';
import TrackMap from '../common/maps/track-map';


export default class FightMapAndCharts extends React.Component {
  constructor() {
    super();
    this.state = {
      highlightedIndex: null,
      trackDetails: null,
      mapProvider: MapProviderService.getProviderKey(dataService.store.pilot)
    };

    this.handleChartPointHover = this.handleChartPointHover.bind(this);
    this.handleToggleMapProvider = this.handleToggleMapProvider.bind(this);
    this.handleCesiumUnavailable = this.handleCesiumUnavailable.bind(this);
  }

  componentDidMount() {
    if (this.props.igc) {
      const trackDetails = igcService.getIgcTrackDetails(this.props.igc);

      this.setState({ trackDetails });
      this.trackCoords = trackDetails.flightPoints.map(({ lat, lng }) => ({ lat, lng }));
    }
  }

  componentDidUpdate(prevProps) {
    // Igc is loaded lazily and can change when navigating between flights
    if (this.props.igc !== prevProps.igc) {
      if (this.props.igc) {
        const trackDetails = igcService.getIgcTrackDetails(this.props.igc);

        this.setState({ trackDetails, highlightedIndex: null });
        this.trackCoords = trackDetails.flightPoints.map(({ lat, lng }) => ({ lat, lng }));
      } else {
        this.trackCoords = null;
        this.setState({ trackDetails: null, highlightedIndex: null });
      }
    }
  }

  handleChartPointHover(index) {
    if (this.props.onPointHover) {
      this.props.onPointHover(index);
    }
    if (this.props.highlightedIndex === undefined) {
      this.setState({ highlightedIndex: index });
    }
  }

  handleToggleMapProvider() {
    const mapProvider = this.state.mapProvider === MapProviderService.keys.cesium
      ? MapProviderService.get2DProviderKey(dataService.store.pilot)
      : MapProviderService.keys.cesium;
    MapProviderService.setStoredProviderKey(mapProvider);
    this.setState({ mapProvider });
  }

  handleCesiumUnavailable() {
    const mapProvider = MapProviderService.get2DProviderKey(dataService.store.pilot);
    MapProviderService.setStoredProviderKey(mapProvider);
    this.setState({ mapProvider });
  }

  getSelectedThermal() {
    const { circleAnalysis, selectedThermalIndex } = this.props;
    if (!circleAnalysis || selectedThermalIndex === null || selectedThermalIndex === undefined) {
      return null;
    }
    return circleAnalysis.thermals[selectedThermalIndex] || null;
  }

  getHighlightedIndex() {
    const selectedThermal = this.getSelectedThermal();
    if (selectedThermal) {
      return selectedThermal.startIndex;
    }
    return this.props.highlightedIndex !== undefined
      ? this.props.highlightedIndex
      : this.state.highlightedIndex;
  }

  renderSiteMap() {
    const siteCoordinates = SiteModel.getLatLng(this.props.siteId);
    // this flight has no site or the site has no coordinates
    if (siteCoordinates === null) {
      return null;
    }

    const site = SiteModel.getItemOutput(this.props.siteId);
    return (
      <StaticMap
        center={siteCoordinates}
        zoomLevel={mapConstants.ZOOM_LEVEL.site}
        sites={[ site ]}
      />
    );
  }

  renderMapProviderToggle() {
    const isCesium = this.state.mapProvider === MapProviderService.keys.cesium;
    return (
      <div className='flight-map-provider-toggle'>
        <button className='flight-map-provider-button' type='button' onClick={this.handleToggleMapProvider}>
          {isCesium ? 'Show 2D map' : 'Show 3D replay'}
        </button>
      </div>
    );
  }

  renderMap(highlightedIndex, highlightedCoords, selectedThermal) {
    if (this.state.mapProvider === MapProviderService.keys.cesium) {
      return (
        <CesiumFlightMap
          flightPoints={this.state.trackDetails.flightPoints}
          flightTime={this.props.flightTime}
          highlightedIndex={highlightedIndex}
          onUnavailable={this.handleCesiumUnavailable}
          terrainProfile={this.props.terrainProfile}
        />
      );
    }

    return (
      <TrackMap
        trackCoords={this.trackCoords}
        markerCoords={highlightedCoords}
        circles={this.props.circleAnalysis ? this.props.circleAnalysis.circles : null}
        selectedThermal={selectedThermal}
        xcProfile={this.props.xcProfile}
      />
    );
  }

  renderTerrainRefinementNotice() {
    const profile = this.props.terrainProfile;
    if (profile && profile.complete === true) {
      return null;
    }

    const progress = this.props.terrainRefinementProgress;
    const progressText = Number.isFinite(progress) ? ` ${progress}%` : '';

    return (
      <div className='terrain-refinement-notice'>
        Terrain resolution improving…{progressText}
      </div>
    );
  }

  render() {
    if (!this.state.trackDetails) {
      return this.renderSiteMap();
    }

    const highlightedIndex = this.getHighlightedIndex();
    const selectedThermal = this.getSelectedThermal();
    let highlightedCoords;
    if (highlightedIndex !== null && highlightedIndex !== undefined) {
      highlightedCoords = this.trackCoords[highlightedIndex];
    }

    return (
      <div>
        {this.renderMapProviderToggle()}
        {this.renderMap(highlightedIndex, highlightedCoords, selectedThermal)}
        {this.renderTerrainRefinementNotice()}
        <FlightSynchronizedCharts
          key={this.props.chartRevision}
          chartTypes={this.props.chartTypes}
          flightPoints={this.state.trackDetails.flightPoints}
          highlightedIndex={highlightedIndex}
          minAltitude={this.state.trackDetails.minAltitude}
          onPointClick={this.props.onPointClick}
          onPointHover={this.handleChartPointHover}
          selectedThermalIndex={this.props.selectedThermalIndex}
          terrainProfile={this.props.terrainProfile}
          thermals={this.props.circleAnalysis ? this.props.circleAnalysis.thermals : []}
          towTime={this.props.towTime}
          xcRoute={this.props.xcProfile ? this.props.xcProfile.route : null}
        />
      </div>
    );
  }
}


FightMapAndCharts.defaultProps = {
  flightTime: null,
  selectedThermalIndex: null,
  terrainProfile: null,
  terrainRefinementProgress: null,
  towTime: null,
  xcProfile: null
};

FightMapAndCharts.propTypes = {
  chartRevision: number,
  chartTypes: arrayOf(string),
  circleAnalysis: object,
  flightTime: string,
  highlightedIndex: number,
  igc: string,
  onPointClick: func,
  onPointHover: func,
  selectedThermalIndex: number,
  siteId: oneOfType([number, string]),
  terrainProfile: object,
  terrainRefinementProgress: number,
  towTime: number,
  xcProfile: object
};
