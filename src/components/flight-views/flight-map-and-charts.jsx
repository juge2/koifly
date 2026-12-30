import React from 'react';
import { arrayOf, bool, func, number, object, oneOfType, string } from 'prop-types';
import Altitude from '../../utils/altitude';
import CesiumFlightMap from '../common/maps/cesium-flight-map';
import dataService from '../../services/data-service';
import ErrorBoundary from '../common/error-boundary';
import FlightSynchronizedCharts from './flight-synchronized-charts';
import igcService from '../../services/igc-service';
import mapConstants from '../../constants/map-constants';
import MapIconButton from '../common/maps/map-icon-button';
import MapProviderService from '../../services/map-provider-service';
import { createStatsCalculator, getStatsVisibility, setStatsVisibility } from '../../services/map-stats-service';
import StaticMap from '../common/maps/static-map';
import SiteModel from '../../models/site';
import TrackMap from '../common/maps/track-map';
import { parseNotes, sortNotesByTrackTime } from '../../utils/flight-notes';
import Util from '../../utils/util';

require('./flight-map-and-charts.less');


const MAP_TRACK_RANGE_DEBOUNCE_MS = 150;


export default class FightMapAndCharts extends React.Component {
  constructor() {
    super();
    this.state = {
      highlightedIndex: null,
      isStatsVisible: getStatsVisibility(),
      mapHoveredIndex: null,
      trackDetails: null,
      trackRange: null,
      mapProvider: MapProviderService.getProviderKey(dataService.store.pilot)
    };
    this.statsCalculator = createStatsCalculator();
    this.chartsRef = null;
    this.trackRangeDebounceTimer = null;
    this.pendingTrackRange = null;

    this.handleChartPointHover = this.handleChartPointHover.bind(this);
    this.handleChartZoomRange = this.handleChartZoomRange.bind(this);
    this.handleMapTrackHover = this.handleMapTrackHover.bind(this);
    this.handleToggleMapProvider = this.handleToggleMapProvider.bind(this);
    this.handleShow2dMap = this.handleShow2dMap.bind(this);
    this.handleToggleStats = this.handleToggleStats.bind(this);
    this.handleMapResetView = this.handleMapResetView.bind(this);
    this.setChartsRef = this.setChartsRef.bind(this);
  }

  componentDidMount() {
    if (this.props.igc) {
      const trackDetails = igcService.getIgcTrackDetails(this.props.igc);

      this.setState({ trackDetails });
      this.trackCoords = trackDetails.flightPoints.map(({ lat, lng }) => ({ lat, lng }));
    }
  }

  componentDidUpdate(prevProps) {
    // A chart or thermal selection replaces the point kept from map hovering.
    if (
      prevProps.selectedThermalIndex !== this.props.selectedThermalIndex ||
      prevProps.highlightedIndex !== this.props.highlightedIndex
    ) {
      if (this.state.mapHoveredIndex !== null && this.state.mapHoveredIndex !== undefined) {
        this.setState({ mapHoveredIndex: null });
      }
    }

    // A note chip jump selects a track point, replacing hover/thermal state.
    if (this.props.focusPoint && prevProps.focusPoint !== this.props.focusPoint) {
      this.setState({
        highlightedIndex: this.props.focusPoint.index,
        mapHoveredIndex: null
      });
    }

    // Igc is loaded lazily and can change when navigating between flights
    if (this.props.igc !== prevProps.igc) {
      if (this.props.igc) {
        const trackDetails = igcService.getIgcTrackDetails(this.props.igc);

        this.setState({
          trackDetails,
          highlightedIndex: null,
          mapHoveredIndex: null,
          trackRange: null
        });
        this.trackCoords = trackDetails.flightPoints.map(({ lat, lng }) => ({ lat, lng }));
      } else {
        this.trackCoords = null;
        this.setState({
          trackDetails: null,
          highlightedIndex: null,
          mapHoveredIndex: null,
          trackRange: null
        });
      }
    }
  }

  componentWillUnmount() {
    if (this.trackRangeDebounceTimer) {
      clearTimeout(this.trackRangeDebounceTimer);
      this.trackRangeDebounceTimer = null;
    }
  }

  handleChartZoomRange(trackRange) {
    this.pendingTrackRange = trackRange || null;
    if (this.trackRangeDebounceTimer) {
      clearTimeout(this.trackRangeDebounceTimer);
    }
    this.trackRangeDebounceTimer = setTimeout(() => {
      this.trackRangeDebounceTimer = null;
      this.commitTrackRange(this.pendingTrackRange);
    }, MAP_TRACK_RANGE_DEBOUNCE_MS);
  }

  handleMapResetView() {
    if (this.trackRangeDebounceTimer) {
      clearTimeout(this.trackRangeDebounceTimer);
      this.trackRangeDebounceTimer = null;
    }
    this.pendingTrackRange = null;
    if (this.chartsRef && this.chartsRef.resetZoom) {
      this.chartsRef.resetZoom();
    }
    this.commitTrackRange(null);
  }

  handleChartPointHover(index) {
    if (this.props.onPointHover) {
      this.props.onPointHover(index);
    }
    if (this.props.highlightedIndex !== undefined) {
      return;
    }

    // Leaving the chart keeps the last hovered point in place. Only a real
    // point replaces it.
    if (index === null || index === undefined) {
      return;
    }
    if (this.state.highlightedIndex === index && this.state.mapHoveredIndex === null) {
      return;
    }
    this.setState({ highlightedIndex: index, mapHoveredIndex: null });
  }

  handleToggleMapProvider() {
    const mapProvider = this.state.mapProvider === MapProviderService.keys.cesium
      ? MapProviderService.get2DProviderKey(dataService.store.pilot)
      : MapProviderService.keys.cesium;
    MapProviderService.setStoredProviderKey(mapProvider);
    this.setState({ mapProvider, isStatsVisible: getStatsVisibility() });
  }

  handleShow2dMap() {
    const mapProvider = MapProviderService.get2DProviderKey(dataService.store.pilot);
    MapProviderService.setStoredProviderKey(mapProvider);
    this.setState({ mapProvider, isStatsVisible: getStatsVisibility() });
  }

  handleMapTrackHover(index) {
    if (this.state.mapHoveredIndex === index) {
      return;
    }
    this.setState({ mapHoveredIndex: index });
  }

  handleToggleStats() {
    this.setState(previousState => {
      const isStatsVisible = !previousState.isStatsVisible;
      setStatsVisibility(isStatsVisible);
      return { isStatsVisible };
    });
  }

  getNotePoints() {
    const trackCoords = this.trackCoords;
    if (!trackCoords) {
      return this.cachedNotePoints || [];
    }

    const sections = sortNotesByTrackTime(parseNotes(this.props.notes)).sections;
    const points = [];
    sections.forEach((section, index) => {
      if (section.pointIndex === null || section.pointIndex === undefined) {
        return;
      }
      const coords = trackCoords[section.pointIndex];
      if (!coords) {
        return;
      }
      points.push({
        id: section.id,
        pointIndex: section.pointIndex,
        lat: coords.lat,
        lng: coords.lng,
        label: String(index + 1),
        title: section.title || `In-flight note ${index + 1}`
      });
    });

    const previous = this.cachedNotePoints || [];
    const isSame = previous.length === points.length && points.every((point, index) => {
      const oldPoint = previous[index];
      return oldPoint.id === point.id &&
        oldPoint.pointIndex === point.pointIndex &&
        oldPoint.lat === point.lat &&
        oldPoint.lng === point.lng &&
        oldPoint.label === point.label &&
        oldPoint.title === point.title;
    });
    if (isSame) {
      return previous;
    }

    this.cachedNotePoints = points;
    return points;
  }

  commitTrackRange(trackRange) {
    const nextRange = trackRange || null;
    this.setState(previousState => {
      const previousRange = previousState.trackRange;
      if (previousRange === nextRange) {
        return null;
      }
      if (previousRange && nextRange &&
        previousRange.startIndex === nextRange.startIndex &&
        previousRange.endIndex === nextRange.endIndex
      ) {
        return null;
      }
      return { trackRange: nextRange };
    });
  }

  setChartsRef(element) {
    this.chartsRef = element;
  }

  getSelectedThermal() {
    const { circleAnalysis, selectedThermalIndex } = this.props;
    if (!circleAnalysis || selectedThermalIndex === null || selectedThermalIndex === undefined) {
      return null;
    }
    return circleAnalysis.thermals[selectedThermalIndex] || null;
  }

  getHighlightedIndex() {
    if (this.state.mapHoveredIndex !== null && this.state.mapHoveredIndex !== undefined) {
      return this.state.mapHoveredIndex;
    }

    const selectedThermal = this.getSelectedThermal();
    if (selectedThermal) {
      return selectedThermal.startIndex;
    }
    return this.props.highlightedIndex !== undefined
      ? this.props.highlightedIndex
      : this.state.highlightedIndex;
  }

  renderSiteMap() {
    if (this.props.site) {
      const rawSite = this.props.site;
      if (rawSite.lat === null || rawSite.lat === undefined ||
        rawSite.lng === null || rawSite.lng === undefined
      ) {
        return null;
      }
      const latLng = { lat: Number(rawSite.lat), lng: Number(rawSite.lng) };
      const site = {
        id: rawSite.id,
        name: rawSite.name,
        location: rawSite.location || '',
        launchAltitude: Altitude.getAltitudeInPilotUnits(rawSite.launchAltitude || 0),
        altitudeUnit: Altitude.getUserAltitudeUnit(),
        coordinates: Util.coordinatesToString(latLng),
        latLng
      };
      return (
        <StaticMap
          key={`site-${rawSite.id}`}
          center={latLng}
          zoomLevel={mapConstants.ZOOM_LEVEL.site}
          sites={[ site ]}
        />
      );
    }

    const siteCoordinates = SiteModel.getLatLng(this.props.siteId);
    // this flight has no site or the site has no coordinates
    if (siteCoordinates === null) {
      return null;
    }

    const site = SiteModel.getItemOutput(this.props.siteId);
    return (
      <StaticMap
        key={`site-${this.props.siteId}`}
        center={siteCoordinates}
        zoomLevel={mapConstants.ZOOM_LEVEL.site}
        sites={[ site ]}
      />
    );
  }

  renderMapOverlayControls() {
    // The 3D map has its own switch in the top-left corner.
    if (this.state.mapProvider === MapProviderService.keys.cesium) {
      return null;
    }

    const canToggleXc = this.props.hasXcProfiles && this.props.onToggleXcVisibility;
    const canToggleNotePoints = this.props.onToggleNotePointsVisibility &&
      this.getNotePoints().length > 0;
    const canToggleMediaPoints = this.props.onToggleMediaPointsVisibility &&
      this.props.mediaPoints && this.props.mediaPoints.length > 0;

    return (
      <div className='flight-map-overlay-controls map-widget-pill'>
        <MapIconButton
          icon='/static/icons/flight-map-3d.svg'
          title='Show 3D replay'
          onClick={this.handleToggleMapProvider}
        />
        {canToggleXc && (
          <MapIconButton
            icon={this.props.isXcVisible
              ? '/static/icons/flight-xc-visible.svg'
              : '/static/icons/flight-xc-hidden.svg'}
            title={this.props.isXcVisible ? 'Hide XC route on map' : 'Show XC route on map'}
            isPressed={this.props.isXcVisible}
            onClick={this.props.onToggleXcVisibility}
          />
        )}
        {canToggleNotePoints && (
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
        {canToggleMediaPoints && (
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
          icon={this.state.isStatsVisible
            ? '/static/icons/flight-map-stats.svg'
            : '/static/icons/flight-map-stats-hidden.svg'}
          title={this.state.isStatsVisible ? 'Hide point stats' : 'Show point stats'}
          isPressed={this.state.isStatsVisible}
          onClick={this.handleToggleStats}
        />
      </div>
    );
  }

  renderStats(highlightedIndex) {
    if (this.state.mapProvider === MapProviderService.keys.cesium || !this.state.isStatsVisible) {
      return null;
    }

    const index = highlightedIndex === null || highlightedIndex === undefined
      ? 0
      : highlightedIndex;
    const rows = this.statsCalculator.getRows(
      this.state.trackDetails.flightPoints,
      index,
      {
        flightTime: this.props.flightTime,
        terrainProfile: this.props.terrainProfile
      }
    );

    if (!rows) {
      return null;
    }

    return (
      <div className='flight-map-stats map-stats'>
        {rows.map(row => (
          <div className='map-stats-row' key={row.label}>
            <span className='map-stats-label'>{row.label}</span>
            <span className='map-stats-value'>{row.value}</span>
          </div>
        ))}
      </div>
    );
  }

  renderMap(highlightedIndex, highlightedCoords, selectedThermal) {
    const mapKey = `${this.props.siteId || ''}:${this.state.mapProvider}:` +
      `${this.props.igc ? this.props.igc.length : 0}`;
    if (this.state.mapProvider === MapProviderService.keys.cesium) {
      return (
        <ErrorBoundary
          resetKey={mapKey}
          title='Map unavailable'
          message='The 3D map could not be displayed. Please try again.'
        >
          <CesiumFlightMap
            flightPoints={this.state.trackDetails.flightPoints}
            flightTime={this.props.flightTime}
            highlightedIndex={highlightedIndex}
            trackRange={this.state.trackRange}
            notePoints={this.getNotePoints()}
            areNotePointsVisible={this.props.areNotePointsVisible}
            onNoteClick={this.props.onNoteClick}
            mediaPoints={this.props.mediaPoints || []}
            areMediaPointsVisible={this.props.areMediaPointsVisible}
            onMediaClick={this.props.onMediaClick}
            onToggleMediaPointsVisibility={this.props.onToggleMediaPointsVisibility}
            onToggleNotePointsVisibility={this.props.onToggleNotePointsVisibility}
            onUnavailable={this.handleShow2dMap}
            onShow2dMap={this.handleShow2dMap}
            onResetView={this.handleMapResetView}
            terrainProfile={this.props.terrainProfile}
          />
        </ErrorBoundary>
      );
    }

    return (
      <ErrorBoundary
        resetKey={mapKey}
        title='Map unavailable'
        message='The map could not be displayed. Please try again.'
      >
        <TrackMap
          trackCoords={this.trackCoords}
          trackRange={this.state.trackRange}
          markerCoords={highlightedCoords}
          circles={this.props.circleAnalysis ? this.props.circleAnalysis.circles : null}
          onTrackHover={this.handleMapTrackHover}
          onTrackClick={this.props.onTrackClick}
          onNoteClick={this.props.onNoteClick}
          focusPoint={this.props.focusPoint}
          notePoints={this.getNotePoints()}
          areNotePointsVisible={this.props.areNotePointsVisible}
          onMediaClick={this.props.onMediaClick}
          mediaPoints={this.props.mediaPoints || []}
          areMediaPointsVisible={this.props.areMediaPointsVisible}
          selectedThermal={selectedThermal}
          xcProfile={this.props.xcProfile}
        />
      </ErrorBoundary>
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

  renderCharts(highlightedIndex) {
    return (
      <ErrorBoundary
        resetKey={`${this.props.igc ? this.props.igc.length : 0}:${this.props.chartRevision || 0}`}
        title='Charts unavailable'
        message='The flight charts could not be displayed. Please try again.'
      >
        <FlightSynchronizedCharts
          key={this.props.chartRevision}
          ref={this.setChartsRef}
          chartTypes={this.props.chartTypes}
          flightPoints={this.state.trackDetails.flightPoints}
          highlightedIndex={highlightedIndex}
          minAltitude={this.state.trackDetails.minAltitude}
          onPointClick={this.props.onPointClick}
          onPointHover={this.handleChartPointHover}
          onZoomRangeChange={this.handleChartZoomRange}
          selectedThermalIndex={this.props.selectedThermalIndex}
          terrainProfile={this.props.terrainProfile}
          thermals={this.props.circleAnalysis ? this.props.circleAnalysis.thermals : []}
          towTime={this.props.towTime}
          xcRoute={this.props.xcProfile ? this.props.xcProfile.route : null}
        />
      </ErrorBoundary>
    );
  }

  renderMapAndCharts(highlightedIndex, highlightedCoords, selectedThermal) {
    const hasStatsPanel = this.state.mapProvider !== MapProviderService.keys.cesium &&
      this.state.isStatsVisible && Boolean(this.state.trackDetails);
    const map = (
      <div className={'flight-map-with-controls' + (hasStatsPanel ? ' x-has-stats' : '')}>
        {this.renderMap(highlightedIndex, highlightedCoords, selectedThermal)}
        {this.renderMapOverlayControls()}
        {this.renderStats(highlightedIndex)}
      </div>
    );
    const notice = this.renderTerrainRefinementNotice();
    const charts = this.renderCharts(highlightedIndex);

    if (this.props.renderSections) {
      return this.props.renderSections({
        mapContent: (
          <React.Fragment>
            {map}
            {notice}
          </React.Fragment>
        ),
        chartsContent: charts
      });
    }

    return (
      <div className='flight-map-and-charts'>
        {map}
        {notice}
        {charts}
      </div>
    );
  }

  render() {
    if (!this.state.trackDetails) {
      if (this.props.renderSections) {
        return this.props.renderSections({ siteMap: this.renderSiteMap() });
      }
      return this.renderSiteMap();
    }

    const highlightedIndex = this.getHighlightedIndex();
    const selectedThermal = this.getSelectedThermal();
    let highlightedCoords;
    if (highlightedIndex !== null && highlightedIndex !== undefined) {
      highlightedCoords = this.trackCoords[highlightedIndex];
    }

    return this.renderMapAndCharts(highlightedIndex, highlightedCoords, selectedThermal);
  }
}


FightMapAndCharts.defaultProps = {
  areMediaPointsVisible: true,
  areNotePointsVisible: true,
  focusPoint: null,
  hasXcProfiles: false,
  isXcVisible: true,
  flightTime: null,
  mediaPoints: null,
  notes: null,
  onMediaClick: null,
  onNoteClick: null,
  onToggleMediaPointsVisibility: null,
  onToggleNotePointsVisibility: null,
  onToggleXcVisibility: null,
  onTrackClick: null,
  renderSections: null,
  selectedThermalIndex: null,
  site: null,
  terrainProfile: null,
  terrainRefinementProgress: null,
  towTime: null,
  xcProfile: null
};

FightMapAndCharts.propTypes = {
  areMediaPointsVisible: bool,
  areNotePointsVisible: bool,
  chartRevision: number,
  focusPoint: object,
  hasXcProfiles: bool,
  isXcVisible: bool,
  mediaPoints: arrayOf(object),
  notes: object,
  onMediaClick: func,
  onNoteClick: func,
  onToggleMediaPointsVisibility: func,
  onToggleNotePointsVisibility: func,
  onToggleXcVisibility: func,
  onTrackClick: func,
  renderSections: func,
  chartTypes: arrayOf(string),
  circleAnalysis: object,
  flightTime: string,
  highlightedIndex: number,
  igc: string,
  onPointClick: func,
  onPointHover: func,
  selectedThermalIndex: number,
  site: object,
  siteId: oneOfType([number, string]),
  terrainProfile: object,
  terrainRefinementProgress: number,
  towTime: number,
  xcProfile: object
};
