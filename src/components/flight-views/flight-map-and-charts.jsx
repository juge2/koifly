import React from 'react';
import { arrayOf, func, number, oneOfType, string } from 'prop-types';
import FlightSynchronizedCharts from './flight-synchronized-charts';
import igcService from '../../services/igc-service';
import mapConstants from '../../constants/map-constants';
import StaticMap from '../common/maps/static-map';
import SiteModel from '../../models/site';
import TrackMap from '../common/maps/track-map';


export default class FightMapAndCharts extends React.Component {
  constructor() {
    super();
    this.state = {
      highlightedIndex: null,
      trackDetails: null
    };

    this.handleChartPointHover = this.handleChartPointHover.bind(this);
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

  getHighlightedIndex() {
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

  render() {
    if (!this.state.trackDetails) {
      return this.renderSiteMap();
    }

    const highlightedIndex = this.getHighlightedIndex();
    let highlightedCoords;
    if (highlightedIndex !== null && highlightedIndex !== undefined) {
      highlightedCoords = this.trackCoords[highlightedIndex];
    }

    return (
      <div>
        <TrackMap
          trackCoords={this.trackCoords}
          markerCoords={highlightedCoords}
        />
        <FlightSynchronizedCharts
          key={this.props.chartRevision}
          chartTypes={this.props.chartTypes}
          flightPoints={this.state.trackDetails.flightPoints}
          highlightedIndex={highlightedIndex}
          minAltitude={this.state.trackDetails.minAltitude}
          onPointClick={this.props.onPointClick}
          onPointHover={this.handleChartPointHover}
        />
      </div>
    );
  }
}


FightMapAndCharts.propTypes = {
  chartRevision: number,
  chartTypes: arrayOf(string),
  highlightedIndex: number,
  igc: string,
  onPointClick: func,
  onPointHover: func,
  siteId: oneOfType([number, string])
};
