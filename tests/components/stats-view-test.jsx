/* eslint-disable */
import { expect } from 'chai';
import sinon from 'sinon';
import StatsView from '../../src/components/stats-views/stats-view';
import BuddyModel from '../../src/models/buddy';
import chartService from '../../src/services/chart-service';
import dataService from '../../src/services/data-service';
import statsViewStore from '../../src/components/stats-views/stats-view-store';
import uiStateService from '../../src/services/ui-state-service';
import { createDefaultStatsLayout } from '../../src/components/stats-views/stats-pane-catalog';

describe('StatsView pilot filter', () => {
  afterEach(() => {
    sinon.restore();
  });

  const newView = () => new StatsView({});

  it('returns null options when there are no accepted buddies', () => {
    sinon.stub(BuddyModel, 'getListOutput').returns({ accepted: [] });

    const view = newView();

    expect(view.getPilotOptions()).to.equal(null);
  });

  it('returns own pilot and accepted buddies as options', () => {
    sinon.stub(BuddyModel, 'getListOutput').returns({
      accepted: [
        { otherPilot: { id: 2, userName: 'Pilot Two', email: 'two@example.com' } }
      ]
    });
    sinon.stub(dataService, 'store').value({ pilot: { id: 1, userName: null, email: 'one@example.com' } });

    const view = newView();
    const options = view.getPilotOptions();

    expect(options).to.deep.equal([
      { value: 1, text: 'one@example.com' },
      { value: 2, text: 'Pilot Two' }
    ]);
  });
});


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

  it('loads stats data for the selected pilot on store changes', () => {
    const statsData = { years: [ 2026 ], flights: [], sites: [], gliders: [], buckets: {} };
    const getStatsData = sinon.stub(chartService, 'getStatsData').returns(statsData);
    const view = new StatsView({});
    attachStateSetter(view);
    view.state.selectedPilotId = 100;

    view.handleDataStoreModified();

    expect(getStatsData.calledOnceWithExactly({ pilotId: 100 })).to.equal(true);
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

  it('queries stats data when the pilot filter changes', () => {
    const statsData = { years: [ 2026 ], flights: [], sites: [], gliders: [], buckets: {} };
    const updateState = sinon.stub(statsViewStore, 'updateState');
    const getStatsData = sinon.stub(chartService, 'getStatsData').returns(statsData);
    const view = new StatsView({});
    attachStateSetter(view);

    view.handlePilotSelect(200);

    expect(updateState.calledOnceWithExactly({
      selectedPilotId: 200,
      selectedSiteId: null,
      selectedFlightIds: []
    })).to.equal(true);
    expect(getStatsData.calledOnceWithExactly({ pilotId: 200 })).to.equal(true);
    expect(view.state.statsData).to.equal(statsData);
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
