import React from 'react';
import Altitude from '../../utils/altitude';
import AppLink from '../common/app-link';
import BubbleChart from '../common/charts/buble-chart';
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
import StatsGridToolbar from './stats-grid-toolbar';
import statsViewStore from './stats-view-store';
import uiStateService from '../../services/ui-state-service';
import Util from '../../utils/util';
import View from '../common/view';
import ViewPresetsMenu from '../common/view-presets-menu';
import {
  buildStatsPaneData,
  createStatsChartContext,
  formatStatsAxisValue,
  formatStatsValue,
  getPaneSummaryStats
} from './stats-pane-data';
import {
  addStatsPane,
  areStatsLayoutsEqual,
  normalizeStatsLayout
} from './stats-layout';
import { createDefaultStatsLayout, getStatsPane } from './stats-pane-catalog';
import {
  getSelectFilterValues,
  isActiveStatsFilter,
  normalizeStatsFilters
} from '../../utils/stats-filters';
import {
  buildStatsViewPreset,
  getDefaultPresetName,
  getNextStatsViewPresetId,
  normalizeStatsPaneAggregations,
  normalizeStatsPaneOverlays,
  normalizeStatsViewPresets,
  resolvePresetFilters
} from '../../utils/stats-view-presets';
import {
  getApplicableStatsAggregations,
  resolveStatsAggregation
} from '../../utils/stats-aggregation';

require('./stats-view.less');


export default class StatsView extends React.Component {
  constructor(props) {
    super(props);
    const storedPresets = uiStateService.getSetting('statsViewPresets', null);
    const presets = normalizeStatsViewPresets(storedPresets);
    if (!Array.isArray(storedPresets)) {
      uiStateService.setSetting('statsViewPresets', presets);
    }
    const storedActivePreset = uiStateService.getSetting('statsActiveViewPreset', null);
    const activePresetId = presets.some(preset => preset.id === storedActivePreset)
      ? storedActivePreset
      : null;

    this.state = {
      statsData: null,
      isLoading: true,
      loadingError: null,
      selectedFlightIds: statsViewStore.selectedFlightIds,
      filters: normalizeStatsFilters(uiStateService.getSetting('statsFilters', {})),
      layout: normalizeStatsLayout(uiStateService.getSetting('statsPaneLayout', null)),
      aggregations: normalizeStatsPaneAggregations(
        uiStateService.getSetting('statsPaneAggregations', {})
      ),
      overlays: normalizeStatsPaneOverlays(
        uiStateService.getSetting('statsPaneOverlays', {})
      ),
      presets,
      activePresetId
    };

    this.paneCharts = {};
    this.paneChartRefs = {};
    this.handleDataStoreModified = this.handleDataStoreModified.bind(this);
    this.handleFilterChange = this.handleFilterChange.bind(this);
    this.handleSiteSelect = this.handleSiteSelect.bind(this);
    this.handleSeriesItemSelect = this.handleSeriesItemSelect.bind(this);
    this.handleTimeRangeSelect = this.handleTimeRangeSelect.bind(this);
    this.handleBubbleClick = this.handleBubbleClick.bind(this);
    this.handleLayoutChange = this.handleLayoutChange.bind(this);
    this.handleAggregationChange = this.handleAggregationChange.bind(this);
    this.handleSummaryToggle = this.handleSummaryToggle.bind(this);
    this.handleAddPane = this.handleAddPane.bind(this);
    this.handleResetLayout = this.handleResetLayout.bind(this);
    this.handlePaneResize = this.handlePaneResize.bind(this);
    this.handlePresetApply = this.handlePresetApply.bind(this);
    this.handlePresetSave = this.handlePresetSave.bind(this);
    this.handlePresetUpdate = this.handlePresetUpdate.bind(this);
    this.handlePresetDelete = this.handlePresetDelete.bind(this);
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
      selectedFlightIds: statsViewStore.selectedFlightIds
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
      uiStateService.setSetting('statsActiveViewPreset', null);
      return { filters: nextFilters, activePresetId: null };
    });

    if (this.state.selectedFlightIds.length) {
      statsViewStore.updateState({ selectedFlightIds: [] });
    }
  }

  handleSiteSelect(siteId) {
    const sites = (this.state.statsData && this.state.statsData.sites) || [];
    const site = sites.find(item => (
      item.rawId !== null && item.rawId !== undefined &&
      String(item.rawId) === String(siteId)
    ));
    if (!site) {
      return;
    }

    const selected = getSelectFilterValues((this.state.filters || {}).siteName) || [];
    const next = selected.indexOf(site.name) !== -1
      ? selected.filter(name => name !== site.name)
      : selected.concat([ site.name ]);
    this.handleFilterChange('siteName', next.length ? next : 'All');
  }

  handleSeriesItemSelect(pane, params) {
    const seriesName = params && params.seriesName;
    if (!seriesName) {
      return;
    }
    let filterKey = null;
    if (pane.seriesBy === 'site') {
      filterKey = 'siteName';
    } else if (pane.seriesBy === 'glider') {
      filterKey = 'gliderName';
    }
    if (!filterKey) {
      return;
    }

    const selected = getSelectFilterValues((this.state.filters || {})[filterKey]) || [];
    const next = selected.indexOf(seriesName) !== -1
      ? selected.filter(value => value !== seriesName)
      : selected.concat([ seriesName ]);
    this.handleFilterChange(filterKey, next.length ? next : 'All');
  }

  handleTimeRangeSelect(category, paneData) {
    const range = paneData && paneData.categoryRanges
      ? paneData.categoryRanges[category]
      : null;
    if (!range) {
      return;
    }
    this.handleFilterChange('formattedDate', {
      from: String(range.from),
      to: String(range.to)
    });
  }

  handleBubbleClick(flightIds) {
    statsViewStore.updateState({ selectedFlightIds: flightIds });
  }

  handleLayoutChange(layout) {
    const normalized = normalizeStatsLayout(layout);
    uiStateService.setSetting('statsPaneLayout', normalized);
    uiStateService.setSetting('statsActiveViewPreset', null);
    this.setState({ layout: normalized, activePresetId: null });
  }

  handleAggregationChange(paneId, aggregation) {
    const pane = getStatsPane(paneId);
    if (!pane) {
      return;
    }
    const resolved = resolveStatsAggregation(pane.metric, pane.aggregation, aggregation);
    this.setState(prev => {
      const next = Object.assign({}, prev.aggregations || {});
      if (resolved === pane.aggregation) {
        delete next[paneId];
      } else {
        next[paneId] = resolved;
      }
      uiStateService.setSetting('statsPaneAggregations', next);
      uiStateService.setSetting('statsActiveViewPreset', null);
      return { aggregations: next, activePresetId: null };
    });
  }

  handleSummaryToggle(paneId, aggregation) {
    const pane = getStatsPane(paneId);
    if (!pane || pane.chartType === 'pie' ||
      getApplicableStatsAggregations(pane.metric).indexOf(aggregation) === -1) {
      return;
    }
    this.setState(prev => {
      const current = (prev.overlays || {})[paneId] || [];
      const nextList = current.indexOf(aggregation) !== -1
        ? current.filter(value => value !== aggregation)
        : current.concat([ aggregation ]);
      const next = Object.assign({}, prev.overlays || {});
      if (nextList.length) {
        next[paneId] = nextList;
      } else {
        delete next[paneId];
      }
      uiStateService.setSetting('statsPaneOverlays', next);
      uiStateService.setSetting('statsActiveViewPreset', null);
      return { overlays: next, activePresetId: null };
    });
  }

  handleAddPane(paneId) {
    const nextLayout = addStatsPane(this.state.layout, paneId);
    if (!areStatsLayoutsEqual(nextLayout, this.state.layout)) {
      this.handleLayoutChange(nextLayout);
    }
  }

  handleResetLayout() {
    const nextLayout = createDefaultStatsLayout();
    if (!areStatsLayoutsEqual(nextLayout, this.state.layout)) {
      this.handleLayoutChange(nextLayout);
    }
  }

  handlePresetApply(presetId) {
    const preset = (this.state.presets || []).find(item => item.id === presetId);
    if (!preset) {
      return;
    }

    const filters = normalizeStatsFilters(
      resolvePresetFilters(preset.filters, this.getCurrentPilotName())
    );
    const layout = normalizeStatsLayout(preset.layout);
    const aggregations = normalizeStatsPaneAggregations(preset.aggregations);
    const overlays = normalizeStatsPaneOverlays(preset.overlays);
    uiStateService.setSetting('statsFilters', filters);
    uiStateService.setSetting('statsPaneLayout', layout);
    uiStateService.setSetting('statsPaneAggregations', aggregations);
    uiStateService.setSetting('statsPaneOverlays', overlays);
    uiStateService.setSetting('statsActiveViewPreset', preset.id);
    this.setState({
      filters,
      layout,
      aggregations,
      overlays,
      activePresetId: preset.id
    });
    statsViewStore.updateState({ selectedFlightIds: [] });
  }

  handlePresetSave(name) {
    this.setState(prev => {
      const trimmedName = typeof name === 'string' ? name.trim() : '';
      const preset = buildStatsViewPreset({
        id: getNextStatsViewPresetId(prev.presets),
        name: trimmedName || getDefaultPresetName(prev.presets),
        layout: prev.layout,
        filters: prev.filters,
        aggregations: prev.aggregations,
        overlays: prev.overlays,
        currentPilotName: this.getCurrentPilotName()
      });
      const presets = prev.presets.concat([ preset ]);
      uiStateService.setSetting('statsViewPresets', presets);
      uiStateService.setSetting('statsActiveViewPreset', preset.id);
      return { presets, activePresetId: preset.id };
    });
  }

  handlePresetUpdate(presetId) {
    this.setState(prev => {
      const existing = prev.presets.find(preset => preset.id === presetId);
      if (!existing) {
        return {};
      }
      const updated = buildStatsViewPreset({
        id: existing.id,
        name: existing.name,
        layout: prev.layout,
        filters: prev.filters,
        aggregations: prev.aggregations,
        overlays: prev.overlays,
        currentPilotName: this.getCurrentPilotName()
      });
      const presets = prev.presets.map(preset => (preset.id === presetId ? updated : preset));
      uiStateService.setSetting('statsViewPresets', presets);
      uiStateService.setSetting('statsActiveViewPreset', presetId);
      return { presets, activePresetId: presetId };
    });
  }

  handlePresetDelete(presetId) {
    this.setState(prev => {
      const presets = prev.presets.filter(preset => preset.id !== presetId);
      const activePresetId = prev.activePresetId === presetId ? null : prev.activePresetId;
      uiStateService.setSetting('statsViewPresets', presets);
      if (activePresetId !== prev.activePresetId) {
        uiStateService.setSetting('statsActiveViewPreset', activePresetId);
      }
      return { presets, activePresetId };
    });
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
        <div className='stats-view'>
          <MobileTopMenu header='Stats'/>
          <NavigationMenu currentView='stats'/>
          {children}
        </div>
      </View>
    );
  }

  renderPaneSummary(pane, chartContext) {
    const stats = getPaneSummaryStats(pane, chartContext);
    if (!stats.length) {
      return null;
    }
    const interactive = pane.chartType === 'bar' || pane.chartType === 'bubble';
    const overlays = (this.state.overlays || {})[pane.id] || [];
    return stats.map(stat => {
      const active = overlays.indexOf(stat.aggregation) !== -1;
      if (!interactive) {
        return (
          <span key={stat.aggregation} className='stats-pane-summary-item'>
            <span className='stats-pane-summary-label'>{stat.label}</span>
            <span className='stats-pane-summary-value'>{stat.formatted}</span>
          </span>
        );
      }
      return (
        <button
          key={stat.aggregation}
          type='button'
          className={'stats-pane-summary-item stats-pane-summary-button' + (active ? ' x-active' : '')}
          aria-pressed={active}
          title={`${active ? 'Hide' : 'Show'} ${stat.label} over time`}
          onClick={() => this.handleSummaryToggle(pane.id, stat.aggregation)}
        >
          <span className='stats-pane-summary-label'>{stat.label}</span>
          <span className='stats-pane-summary-value'>{stat.formatted}</span>
        </button>
      );
    });
  }

  renderPaneContent(pane, chartContext) {
    if (!chartContext || !chartContext.baseData) {
      return null;
    }

    const aggregation = resolveStatsAggregation(
      pane.metric,
      pane.aggregation,
      (this.state.aggregations || {})[pane.id]
    );
    const paneWithAggregation = Object.assign({}, pane, { aggregation });
    const overlays = (this.state.overlays || {})[pane.id] || [];
    const data = buildStatsPaneData(paneWithAggregation, chartContext, overlays);
    const id = `stats-pane-${pane.id}`;
    const chartRef = this.getPaneChartRef(pane.id);
    const formatValue = value => formatStatsValue(pane.metric, value);
    const formatAxisValue = value => formatStatsAxisValue(pane.metric, value);

    if (pane.chartType === 'pie') {
      return (
        <PieChart
          chartData={data.chartData}
          formatValue={formatValue}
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
          formatAxisValue={formatAxisValue}
          formatValue={formatValue}
          id={id}
          onClick={this.handleBubbleClick}
          overlaySeries={data.overlaySeries || []}
          ref={chartRef}
        />
      );
    }

    return (
      <HistogramChart
        canSelect={data.canSelect}
        categories={data.categories}
        chartData={data.chartData}
        formatAxisValue={formatAxisValue}
        formatValue={formatValue}
        id={id}
        onBackgroundClick={category => this.handleTimeRangeSelect(category, data)}
        onItemClick={params => this.handleSeriesItemSelect(pane, params)}
        overlaySeries={data.overlaySeries || []}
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
        <div className='stats-view'>
          <MobileTopMenu header='Stats'/>
          <NavigationMenu currentView='stats'/>

          <Section>
            <StatsGridToolbar
              layout={this.state.layout}
              onAddPane={this.handleAddPane}
              onResetLayout={this.handleResetLayout}
            >
              <ViewPresetsMenu
                presets={this.state.presets}
                activePresetId={this.state.activePresetId}
                onApply={this.handlePresetApply}
                onSave={this.handlePresetSave}
                onUpdate={this.handlePresetUpdate}
                onDelete={this.handlePresetDelete}
              />
            </StatsGridToolbar>

            <StatsFilterBar
              filters={this.state.filters}
              rows={statsData.flights || []}
              currentPilotName={this.getCurrentPilotName()}
              onChange={this.handleFilterChange}
              uiStateKey='statsFilterCollapsed'
            />

            <StatsGrid
              layout={this.state.layout}
              aggregations={this.state.aggregations}
              onChangeLayout={this.handleLayoutChange}
              onAggregationChange={this.handleAggregationChange}
              onPaneResize={this.handlePaneResize}
              renderPaneContent={pane => this.renderPaneContent(pane, chartContext)}
              renderPaneSummary={pane => this.renderPaneSummary(pane, chartContext)}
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
        </div>
      </View>
    );
  }
}
