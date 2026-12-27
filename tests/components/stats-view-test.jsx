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

  it('resets time drill-down when the date filter changes', () => {
    const updateState = sinon.stub(statsViewStore, 'updateState');
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.selectedYear = 2026;
    view.state.selectedMonth = 'Feb';

    view.handleFilterChange('formattedDate', { shortcut: 'thisYearSoFar' });

    expect(updateState.calledOnceWithExactly({
      selectedYear: null,
      selectedMonth: null,
      selectedFlightIds: []
    })).to.equal(true);
  });

  it('drills into a month-year category from a rolling date range', () => {
    const updateState = sinon.stub(statsViewStore, 'updateState');
    const view = new StatsView({});
    attachStateSetter(view);

    view.handleTimeRangeSelect('Mar 2026');

    expect(updateState.calledOnceWithExactly({
      selectedYear: 2026,
      selectedMonth: 'Mar',
      selectedFlightIds: []
    })).to.equal(true);
  });

  it('unzooms a rolling-range month selection back to the range view', () => {
    const updateState = sinon.stub(statsViewStore, 'updateState');
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.filters = { formattedDate: { shortcut: 'lastYear' } };
    view.state.selectedYear = 2025;
    view.state.selectedMonth = 'Feb';

    view.handleUnzoom();

    expect(updateState.calledOnceWithExactly({
      selectedYear: null,
      selectedMonth: null,
      selectedFlightIds: []
    })).to.equal(true);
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
