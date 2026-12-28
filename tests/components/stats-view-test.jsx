/* eslint-disable */
import { expect } from 'chai';
import sinon from 'sinon';
import StatsView from '../../src/components/stats-views/stats-view';
import chartService from '../../src/services/chart-service';
import statsViewStore from '../../src/components/stats-views/stats-view-store';
import uiStateService from '../../src/services/ui-state-service';
import { createDefaultStatsLayout } from '../../src/components/stats-views/stats-pane-catalog';

describe('StatsView grid state', () => {
  const attachStateSetter = view => {
    view.setState = updater => {
      const changes = typeof updater === 'function' ? updater(view.state) : updater;
      view.state = Object.assign({}, view.state, changes);
    };
  };

  beforeEach(() => {
    uiStateService.reset();
  });

  afterEach(() => {
    uiStateService.reset();
    sinon.restore();
  });

  it('seeds the default pane layout and persists normalized layout changes', () => {
    const view = new StatsView({});
    attachStateSetter(view);

    expect(view.state.layout).to.deep.equal(createDefaultStatsLayout());

    view.handleLayoutChange([
      { i: 'xcDistanceByTime', x: 0, y: 40, w: 6, h: 4 },
      { i: 'unknownPane', x: 0, y: 0, w: 6, h: 4 }
    ]);

    expect(view.state.layout).to.deep.equal([
      { i: 'xcDistanceByTime', x: 0, y: 40, w: 6, h: 4 }
    ]);
    expect(uiStateService.getSetting('statsPaneLayout')).to.deep.equal(view.state.layout);
  });

  it('keeps a deleted-to-empty layout instead of reseeding the default', () => {
    const view = new StatsView({});
    attachStateSetter(view);

    view.handleLayoutChange([]);

    expect(view.state.layout).to.deep.equal([]);
    expect(uiStateService.getSetting('statsPaneLayout')).to.deep.equal([]);

    const reloaded = new StatsView({});
    expect(reloaded.state.layout).to.deep.equal([]);
  });

  it('loads stats data on store changes', () => {
    const statsData = { years: [2026], flights: [], sites: [], gliders: [], buckets: {} };
    const getStatsData = sinon.stub(chartService, 'getStatsData').returns(statsData);
    const view = new StatsView({});
    attachStateSetter(view);

    view.handleDataStoreModified();

    expect(getStatsData.calledOnce).to.equal(true);
    expect(getStatsData.firstCall.args).to.deep.equal([]);
    expect(view.state.statsData).to.equal(statsData);
    expect(view.state.loadingError).to.equal(null);
    expect(view.state.isLoading).to.equal(false);
  });

  it('stores stats loading errors', () => {
    const error = { message: 'boom' };
    sinon.stub(chartService, 'getStatsData').returns({ error });
    const view = new StatsView({});
    attachStateSetter(view);

    view.handleDataStoreModified();

    expect(view.state.loadingError).to.equal(error);
    expect(view.state.isLoading).to.equal(false);
  });

  it('loads normalized stats filters from stored settings', () => {
    uiStateService.setSetting('statsFilters', {
      siteName: ['Alpha'],
      pilotName: 'All',
      formattedDate: { shortcut: 'lastYear' }
    });

    const view = new StatsView({});
    expect(view.state.filters).to.deep.equal({
      siteName: ['Alpha'],
      formattedDate: { shortcut: 'lastYear' }
    });
  });

  it('persists filter changes and clears inactive filters', () => {
    const updateState = sinon.stub(statsViewStore, 'updateState');
    const view = new StatsView({});
    attachStateSetter(view);

    view.handleFilterChange('siteName', ['Alpha', 'Beta']);
    expect(view.state.filters).to.deep.equal({ siteName: ['Alpha', 'Beta'] });
    expect(uiStateService.getSetting('statsFilters')).to.deep.equal({
      siteName: ['Alpha', 'Beta']
    });

    view.handleFilterChange('formattedDate', { shortcut: 'lastYear' });
    expect(updateState.called).to.equal(false);

    view.handleFilterChange('siteName', 'All');
    expect(view.state.filters).to.deep.equal({ formattedDate: { shortcut: 'lastYear' } });
    expect(uiStateService.getSetting('statsFilters')).to.deep.equal({
      formattedDate: { shortcut: 'lastYear' }
    });
  });

  it('toggles the site filter when a pie slice is clicked', () => {
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.statsData = {
      sites: [
        { id: '10', rawId: 10, name: 'Alpha' },
        { id: '11', rawId: 11, name: 'Beta' }
      ]
    };

    view.handleSiteSelect(10);
    expect(view.state.filters).to.deep.equal({ siteName: [ 'Alpha' ] });
    expect(uiStateService.getSetting('statsFilters')).to.deep.equal({
      siteName: [ 'Alpha' ]
    });

    view.handleSiteSelect(11);
    expect(view.state.filters).to.deep.equal({ siteName: [ 'Alpha', 'Beta' ] });

    view.handleSiteSelect(10);
    expect(view.state.filters).to.deep.equal({ siteName: [ 'Beta' ] });

    view.handleSiteSelect(11);
    expect(view.state.filters).to.deep.equal({});
  });

  it('sets the date range filter when a time chart bar is clicked', () => {
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.filters = { siteName: [ 'Alpha' ] };

    view.handleTimeRangeSelect('Feb 2026', {
      categoryRanges: {
        'Feb 2026': { from: 20260201, to: 20260228 }
      }
    });

    expect(view.state.filters).to.deep.equal({
      siteName: [ 'Alpha' ],
      formattedDate: { from: '20260201', to: '20260228' }
    });
    expect(uiStateService.getSetting('statsFilters')).to.deep.equal(view.state.filters);
  });

  it('sets the date range filter when a year bar is clicked', () => {
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.filters = { siteName: [ 'Alpha' ] };

    view.handleTimeRangeSelect(2026, {
      categoryRanges: {
        '2026': { from: 20260101, to: 20261231 }
      }
    });

    expect(view.state.filters).to.deep.equal({
      siteName: [ 'Alpha' ],
      formattedDate: { from: '20260101', to: '20261231' }
    });
  });

  it('toggles site and glider filters when chart series items are clicked', () => {
    const view = new StatsView({});
    attachStateSetter(view);
    const sitePane = { seriesBy: 'site' };
    const gliderPane = { seriesBy: 'glider' };

    view.handleSeriesItemSelect(sitePane, { seriesName: 'Alpha' });
    expect(view.state.filters).to.deep.equal({ siteName: [ 'Alpha' ] });

    view.handleSeriesItemSelect(sitePane, { seriesName: 'Beta' });
    expect(view.state.filters).to.deep.equal({ siteName: [ 'Alpha', 'Beta' ] });

    view.handleSeriesItemSelect(sitePane, { seriesName: 'Alpha' });
    expect(view.state.filters).to.deep.equal({ siteName: [ 'Beta' ] });

    view.handleSeriesItemSelect(gliderPane, { seriesName: 'Wing' });
    expect(view.state.filters).to.deep.equal({
      siteName: [ 'Beta' ],
      gliderName: [ 'Wing' ]
    });

    view.handleSeriesItemSelect({ seriesBy: 'none' }, { seriesName: 'Total' });
    view.handleSeriesItemSelect(gliderPane, {});
    expect(view.state.filters).to.deep.equal({
      siteName: [ 'Beta' ],
      gliderName: [ 'Wing' ]
    });
  });

  it('ignores clicks on chart categories without a time range', () => {
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.filters = { siteName: [ 'Alpha' ] };

    view.handleTimeRangeSelect('14', { categoryRanges: {} });

    expect(view.state.filters).to.deep.equal({ siteName: [ 'Alpha' ] });
  });

  it('switches pane aggregation and clears the active view', () => {
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.activePresetId = 'some-view';

    view.handleAggregationChange('airtimeBySite', 'avg');

    expect(view.state.aggregations).to.deep.equal({ airtimeBySite: 'avg' });
    expect(uiStateService.getSetting('statsPaneAggregations')).to.deep.equal({
      airtimeBySite: 'avg'
    });
    expect(view.state.activePresetId).to.equal(null);
    expect(uiStateService.getSetting('statsActiveViewPreset')).to.equal(null);

    view.handleAggregationChange('airtimeBySite', 'sum');
    expect(view.state.aggregations).to.deep.equal({});
  });

  it('toggles summary overlay plots and clears the active view', () => {
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.activePresetId = 'some-view';

    view.handleSummaryToggle('airtimeByTime', 'avg');
    expect(view.state.overlays).to.deep.equal({ airtimeByTime: [ 'avg' ] });
    expect(uiStateService.getSetting('statsPaneOverlays')).to.deep.equal({
      airtimeByTime: [ 'avg' ]
    });
    expect(view.state.activePresetId).to.equal(null);

    view.handleSummaryToggle('airtimeByTime', 'max');
    expect(view.state.overlays).to.deep.equal({ airtimeByTime: [ 'avg', 'max' ] });

    view.handleSummaryToggle('airtimeByTime', 'avg');
    expect(view.state.overlays).to.deep.equal({ airtimeByTime: [ 'max' ] });

    view.handleSummaryToggle('flightsBySite', 'sum');
    expect(view.state.overlays).to.deep.equal({ airtimeByTime: [ 'max' ] });

    view.handleSummaryToggle('flightCountByTime', 'avg');
    expect(view.state.overlays).to.deep.equal({ airtimeByTime: [ 'max' ] });
  });

  it('adds panes and resets the layout from the toolbar', () => {
    const view = new StatsView({});
    attachStateSetter(view);

    view.handleAddPane('airtimeByGlider');
    expect(view.state.layout.some(item => item.i === 'airtimeByGlider')).to.equal(true);
    expect(uiStateService.getSetting('statsPaneLayout')).to.deep.equal(view.state.layout);
    expect(view.state.activePresetId).to.equal(null);

    view.handleResetLayout();
    expect(view.state.layout).to.deep.equal(createDefaultStatsLayout());
    expect(uiStateService.getSetting('statsPaneLayout')).to.deep.equal(view.state.layout);
  });

  it('resizes registered pane charts', () => {
    const view = new StatsView({});
    const resize = sinon.spy();
    view.registerPaneChart('flightsBySite', { resize });

    view.handlePaneResize('flightsBySite');
    expect(resize.calledOnce).to.equal(true);

    view.registerPaneChart('flightsBySite', null);
    view.handlePaneResize('flightsBySite');
    expect(resize.calledOnce).to.equal(true);
  });
});
