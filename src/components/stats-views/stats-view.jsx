import React from 'react';
import Altitude from '../../utils/altitude';
import AppLink from '../common/app-link';
import BubbleChart from '../common/charts/buble-chart';
import Button from '../common/buttons/button';
import chartService from '../../services/chart-service';
import dataService from '../../services/data-service';
import EmptyList from '../common/empty-list';
import ErrorBox from '../common/notice/error-box';
import FlightModel from '../../models/flight';
import HistogramChart from '../common/charts/histogram-chart';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import PieChart from '../common/charts/pie-chart';
import pubSub from '../../utils/pubsub';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionRow from '../common/section/section-row';
import StatsFilterBar from './stats-filter-bar';
import StatsGrid from './stats-grid';
import statsViewStore from './stats-view-store';
import uiStateService from '../../services/ui-state-service';
import Util from '../../utils/util';
import View from '../common/view';
import {
  buildStatsPaneData,
  createStatsChartContext,
  formatStatsAxisValue,
  formatStatsValue,
  parseMonthYearLabel
} from './stats-pane-data';
import { normalizeStatsLayout } from './stats-layout';
import { isActiveStatsFilter, normalizeStatsFilters } from '../../utils/stats-filters';

require('./stats-view.less');


export default class StatsView extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      statsData: null,
      isLoading: true,
      loadingError: null,
      selectedFlightIds: statsViewStore.selectedFlightIds,
      selectedSiteId: statsViewStore.selectedSiteId,
      selectedYear: statsViewStore.selectedYear,
      selectedMonth: statsViewStore.selectedMonth,
      filters: normalizeStatsFilters(uiStateService.getSetting('statsFilters', {})),
      layout: normalizeStatsLayout(uiStateService.getSetting('statsPaneLayout', null))
    };

    this.paneCharts = {};
    this.paneChartRefs = {};
    this.handleDataStoreModified = this.handleDataStoreModified.bind(this);
    this.handleFilterChange = this.handleFilterChange.bind(this);
    this.handleSiteSelect = this.handleSiteSelect.bind(this);
    this.handleTimeRangeSelect = this.handleTimeRangeSelect.bind(this);
    this.handleUnzoom = this.handleUnzoom.bind(this);
    this.handleBubbleClick = this.handleBubbleClick.bind(this);
    this.handleLayoutChange = this.handleLayoutChange.bind(this);
    this.handlePaneResize = this.handlePaneResize.bind(this);
    this.registerPaneChart = this.registerPaneChart.bind(this);
  }

  componentDidMount() {
    pubSub.on(statsViewStore.events.STATS_VIEW_STORE_UPDATED, this.handleStatsViewStoreModified, this);
  }

  componentWillUnmount() {
    pubSub.removeListener(statsViewStore.events.STATS_VIEW_STORE_UPDATED, this.handleStatsViewStoreModified, this);
  }

  handleStatsViewStoreModified() {
    this.setState({
      selectedFlightIds: statsViewStore.selectedFlightIds,
      selectedSiteId: statsViewStore.selectedSiteId,
      selectedYear: statsViewStore.selectedYear,
      selectedMonth: statsViewStore.selectedMonth
    });
  }

  handleDataStoreModified() {
    const statsData = chartService.getStatsData();
    if (!statsData) {
      return;
    }
    if (statsData.error) {
      this.setState({
        loadingError: statsData.error,
        isLoading: false
      });
      return;
    }

    this.setState({
      statsData,
      loadingError: null,
      isLoading: false
    });
  }

  handleFilterChange(columnKey, filterValue) {
    this.setState(prev => {
      const currentFilters = prev.filters || {};
      const nextFilters = Object.assign({}, currentFilters);
      if (isActiveStatsFilter(filterValue)) {
        nextFilters[columnKey] = filterValue;
      } else {
        delete nextFilters[columnKey];
      }
      uiStateService.setSetting('statsFilters', nextFilters);
      return { filters: nextFilters };
    });

    if (columnKey === 'formattedDate' && (this.state.selectedYear || this.state.selectedMonth)) {
      statsViewStore.updateState({ selectedYear: null, selectedMonth: null, selectedFlightIds: [] });
    } else if (this.state.selectedFlightIds.length) {
      statsViewStore.updateState({ selectedFlightIds: [] });
    }
  }

  handleSiteSelect(siteId) {
    const selectedSiteId = (this.state.selectedSiteId === siteId) ? null : siteId;
    statsViewStore.updateState({ selectedSiteId, selectedFlightIds: [] });
  }

  handleTimeRangeSelect(timeRange) {
    if (!this.state.selectedYear) {
      const parsedMonth = parseMonthYearLabel(timeRange);
      if (parsedMonth) {
        statsViewStore.updateState({
          selectedYear: parsedMonth.year,
          selectedMonth: parsedMonth.monthShort,
          selectedFlightIds: []
        });
        return;
      }
      statsViewStore.updateState({ selectedYear: timeRange, selectedFlightIds: [] });
    } else if (!this.state.selectedMonth) {
      statsViewStore.updateState({ selectedMonth: timeRange, selectedFlightIds: [] });
    }
  }

  handleYearSelect(year) {
    if (year) {
      statsViewStore.updateState({ selectedYear: year, selectedFlightIds: [] });
    } else {
      statsViewStore.updateState({ selectedYear: null, selectedMonth: null, selectedFlightIds: [] });
    }
  }

  handleMonthSelect(monthShort) {
    statsViewStore.updateState({ selectedMonth: monthShort, selectedFlightIds: [] });
  }

  handleUnzoom() {
    if (this.state.selectedMonth) {
      if (isActiveStatsFilter((this.state.filters || {}).formattedDate)) {
        statsViewStore.updateState({
          selectedYear: null,
          selectedMonth: null,
          selectedFlightIds: []
        });
      } else {
        this.handleMonthSelect(null);
      }
    } else if (this.state.selectedYear) {
      this.handleYearSelect(null);
    }
  }

  handleBubbleClick(flightIds) {
    statsViewStore.updateState({ selectedFlightIds: flightIds });
  }

  handleLayoutChange(layout) {
    const normalized = normalizeStatsLayout(layout);
    uiStateService.setSetting('statsPaneLayout', normalized);
    this.setState({ layout: normalized });
  }

  handlePaneResize(paneId) {
    const chart = this.paneCharts[paneId];
    if (chart && typeof chart.resize === 'function') {
      chart.resize();
    }
  }

  registerPaneChart(paneId, chart) {
    if (chart) {
      this.paneCharts[paneId] = chart;
    } else {
      delete this.paneCharts[paneId];
    }
  }

  getPaneChartRef(paneId) {
    if (!this.paneChartRefs[paneId]) {
      this.paneChartRefs[paneId] = chart => this.registerPaneChart(paneId, chart);
    }
    return this.paneChartRefs[paneId];
  }

  getCurrentPilotName() {
    const pilot = dataService.store && dataService.store.pilot;
    return pilot && (pilot.userName || pilot.email) || null;
  }

  renderSimpleLayout(children) {
    return (
      <View onStoreModified={this.handleDataStoreModified} error={this.state.loadingError}>
        <MobileTopMenu header='Stats'/>
        <NavigationMenu currentView='stats'/>
        {children}
      </View>
    );
  }

  renderUnzoomButton() {
    if (!this.state.selectedYear) {
      return null;
    }
    return (
      <div className='stats-view__unzoom'>
        <Button
          caption={this.state.selectedMonth ? '< Months' : '< Years'}
          isFitContent={true}
          isAllScreens={true}
          isSmall={true}
          onClick={this.handleUnzoom}
        />
      </div>
    );
  }

  renderPaneContent(pane, chartContext) {
    if (!chartContext || !chartContext.baseData) {
      return null;
    }

    const data = buildStatsPaneData(pane, chartContext);
    const id = `stats-pane-${pane.id}`;
    const chartRef = this.getPaneChartRef(pane.id);

    if (pane.chartType === 'pie') {
      return (
        <PieChart
          chartData={data.chartData}
          formatValue={value => formatStatsValue(pane.metric, value)}
          id={id}
          onClick={this.handleSiteSelect}
          ref={chartRef}
        />
      );
    }

    if (pane.chartType === 'bubble') {
      return (
        <BubbleChart
          altitudeUnit={data.altitudeUnit}
          categories={data.categories}
          chartData={data.chartData}
          id={id}
          onClick={this.handleBubbleClick}
          ref={chartRef}
        />
      );
    }

    return (
      <HistogramChart
        canSelect={data.canSelect}
        categories={data.categories}
        chartData={data.chartData}
        formatAxisValue={value => formatStatsAxisValue(pane.metric, value)}
        formatValue={value => formatStatsValue(pane.metric, value)}
        id={id}
        onClick={this.handleTimeRangeSelect}
        ref={chartRef}
      />
    );
  }

  render() {
    if (this.state.loadingError) {
      return this.renderSimpleLayout(
        <ErrorBox error={this.state.loadingError} onTryAgain={this.handleDataStoreModified}/>
      );
    }

    if (this.state.isLoading) {
      return this.renderSimpleLayout(<SectionLoader/>);
    }

    const statsData = this.state.statsData;
    if (!statsData || !statsData.years || statsData.years.length === 0) {
      return this.renderSimpleLayout(
        <Section>
          <EmptyList className='stats-view__empty' ofWhichItems='flights on any sites' />
        </Section>
      );
    }

    const chartContext = createStatsChartContext(statsData, this.state);
    const bubbleFlights = this.state.selectedFlightIds
      .map(flightId => FlightModel.getItemOutput(flightId))
      .filter(flight => !!flight && !flight.error);

    return (
      <View onStoreModified={this.handleDataStoreModified}>
        <MobileTopMenu header='Stats'/>
        <NavigationMenu currentView='stats'/>

        <Section>
          <StatsFilterBar
            filters={this.state.filters}
            rows={statsData.flights || []}
            currentPilotName={this.getCurrentPilotName()}
            onChange={this.handleFilterChange}
            uiStateKey='statsFilterCollapsed'
          />

          <SectionRow>
            <div className='stats-view__description'>
              Or click on the charts to select corresponding site or time range.
            </div>
            {this.renderUnzoomButton()}
          </SectionRow>

          <StatsGrid
            layout={this.state.layout}
            onChangeLayout={this.handleLayoutChange}
            onPaneResize={this.handlePaneResize}
            renderPaneContent={pane => this.renderPaneContent(pane, chartContext)}
          />

          {!!bubbleFlights.length && (
            <SectionRow isLast={true}>
              <table className='stats-view__flights-table'>
                <tbody>
                  {bubbleFlights.map((flight, index) => (
                    <tr key={flight.id}>
                      <td><AppLink href={`/flight/${flight.id}`}>Flight {index + 1}:</AppLink></td>
                      <td>{Util.formatDate(flight.date)}</td>
                      <td>{flight.siteName}</td>
                      <td>{Altitude.formatAltitudeShort(flight.altitude)}</td>
                      <td>{Util.formatTime(flight.airtime)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </SectionRow>
          )}
        </Section>
      </View>
    );
  }
}
