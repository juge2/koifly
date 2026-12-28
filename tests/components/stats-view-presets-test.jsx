/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import StatsView from '../../src/components/stats-views/stats-view';
import statsViewStore from '../../src/components/stats-views/stats-view-store';
import uiStateService from '../../src/services/ui-state-service';
import { createDefaultStatsLayout } from '../../src/components/stats-views/stats-pane-catalog';
import {
  CURRENT_PILOT_MARKER,
  DEFAULT_STATS_VIEW_PRESET_ID
} from '../../src/utils/stats-view-presets';


describe('StatsView saved presets', () => {
  let originalPilot;

  const createView = () => {
    const view = new StatsView({});
    view.setState = updater => {
      const changes = typeof updater === 'function' ? updater(view.state) : updater;
      view.state = Object.assign({}, view.state, changes);
    };
    return view;
  };

  beforeEach(() => {
    uiStateService.reset();
    originalPilot = dataService.store.pilot;
    dataService.store.pilot = {
      id: 7,
      userName: 'Pilot One',
      email: 'pilot@example.com'
    };
  });

  afterEach(() => {
    uiStateService.reset();
    dataService.store.pilot = originalPilot;
    Sinon.restore();
  });

  it('seeds the removable default Me / This year preset', () => {
    const view = createView();

    expect(view.state.presets).to.have.lengthOf(1);
    expect(view.state.presets[0].id).to.equal(DEFAULT_STATS_VIEW_PRESET_ID);
    expect(view.state.presets[0].name).to.equal('Me / This year');
    expect(view.state.presets[0].layout).to.deep.equal(createDefaultStatsLayout());
    expect(view.state.presets[0].filters).to.deep.equal({
      pilotName: [ CURRENT_PILOT_MARKER ],
      formattedDate: { shortcut: 'thisYearSoFar' }
    });
    expect(uiStateService.getSetting('statsViewPresets')).to.deep.equal(view.state.presets);
  });

  it('applies a preset and restores panes, layout, resolved filters and resets drill state', () => {
    uiStateService.setSetting('statsFilters', { siteName: [ 'Old site' ] });
    uiStateService.setSetting('statsPaneLayout', []);
    const view = createView();
    const updateState = Sinon.stub(statsViewStore, 'updateState');

    view.handlePresetApply(DEFAULT_STATS_VIEW_PRESET_ID);

    expect(view.state.filters).to.deep.equal({
      pilotName: [ 'Pilot One' ],
      formattedDate: { shortcut: 'thisYearSoFar' }
    });
    expect(view.state.layout).to.deep.equal(createDefaultStatsLayout());
    expect(view.state.activePresetId).to.equal(DEFAULT_STATS_VIEW_PRESET_ID);
    expect(uiStateService.getSetting('statsFilters')).to.deep.equal(view.state.filters);
    expect(uiStateService.getSetting('statsPaneLayout')).to.deep.equal(view.state.layout);
    expect(uiStateService.getSetting('statsPaneAggregations')).to.deep.equal({});
    expect(uiStateService.getSetting('statsPaneOverlays')).to.deep.equal({});
    expect(uiStateService.getSetting('statsActiveViewPreset')).to.equal(DEFAULT_STATS_VIEW_PRESET_ID);
    expect(updateState.calledOnceWithExactly({
      selectedFlightIds: []
    })).to.equal(true);

    const reloaded = createView();
    expect(reloaded.state.activePresetId).to.equal(DEFAULT_STATS_VIEW_PRESET_ID);
  });

  it('resolves the default preset to the current pilot at apply time', () => {
    const view = createView();
    Sinon.stub(statsViewStore, 'updateState');
    dataService.store.pilot = {
      id: 8,
      userName: null,
      email: 'new@example.com'
    };

    view.handlePresetApply(DEFAULT_STATS_VIEW_PRESET_ID);

    expect(view.state.filters.pilotName).to.deep.equal([ 'new@example.com' ]);
  });

  it('clears the active preset after manual filter or layout changes', () => {
    const view = createView();
    Sinon.stub(statsViewStore, 'updateState');
    view.handlePresetApply(DEFAULT_STATS_VIEW_PRESET_ID);

    view.handleFilterChange('siteName', [ 'Beta' ]);
    expect(view.state.activePresetId).to.equal(null);
    expect(uiStateService.getSetting('statsActiveViewPreset')).to.equal(null);
    expect(view.state.filters).to.deep.equal({
      pilotName: [ 'Pilot One' ],
      formattedDate: { shortcut: 'thisYearSoFar' },
      siteName: [ 'Beta' ]
    });

    view.handlePresetApply(DEFAULT_STATS_VIEW_PRESET_ID);
    view.handleLayoutChange([ { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 } ]);
    expect(view.state.activePresetId).to.equal(null);
    expect(uiStateService.getSetting('statsActiveViewPreset')).to.equal(null);
  });

  it('saves, updates and deletes presets with the current dashboard state', () => {
    const view = createView();
    view.handleFilterChange('siteName', [ 'Beta' ]);
    view.handleFilterChange('pilotName', [ 'Pilot One' ]);
    view.handleLayoutChange([ { i: 'xcDistanceByTime', x: 0, y: 0, w: 6, h: 4 } ]);
    view.handleAggregationChange('xcDistanceByTime', 'avg');
    view.handleSummaryToggle('xcDistanceByTime', 'max');

    view.handlePresetSave('  My view  ');

    expect(view.state.presets).to.have.lengthOf(2);
    const saved = view.state.presets[1];
    expect(saved.name).to.equal('My view');
    expect(saved.id).to.equal('stats-view-preset-1');
    expect(saved.layout).to.deep.equal([
      { i: 'xcDistanceByTime', x: 0, y: 0, w: 6, h: 4 }
    ]);
    expect(saved.filters).to.deep.equal({
      siteName: [ 'Beta' ],
      pilotName: [ CURRENT_PILOT_MARKER ]
    });
    expect(saved.aggregations).to.deep.equal({
      xcDistanceByTime: 'avg'
    });
    expect(saved.overlays).to.deep.equal({
      xcDistanceByTime: [ 'max' ]
    });
    expect(view.state.activePresetId).to.equal(saved.id);
    expect(uiStateService.getSetting('statsViewPresets')).to.deep.equal(view.state.presets);

    view.handleFilterChange('siteName', [ 'Gamma' ]);
    view.handleLayoutChange(createDefaultStatsLayout());
    view.handleAggregationChange('xcDistanceByTime', 'max');
    view.handleSummaryToggle('xcDistanceByTime', 'min');
    view.handlePresetUpdate(saved.id);

    const updated = view.state.presets.find(preset => preset.id === saved.id);
    expect(updated.name).to.equal('My view');
    expect(updated.filters.siteName).to.deep.equal([ 'Gamma' ]);
    expect(updated.layout).to.deep.equal(createDefaultStatsLayout());
    expect(updated.aggregations).to.deep.equal({ xcDistanceByTime: 'max' });
    expect(updated.overlays).to.deep.equal({ xcDistanceByTime: ['max', 'min'] });
    expect(view.state.activePresetId).to.equal(saved.id);

    view.handlePresetDelete(saved.id);
    expect(view.state.presets.map(preset => preset.id)).to.deep.equal([
      DEFAULT_STATS_VIEW_PRESET_ID
    ]);
    expect(view.state.activePresetId).to.equal(null);
  });

  it('generates a default name when saving without one', () => {
    const view = createView();
    view.handlePresetSave('   ');

    expect(view.state.presets[1].name).to.equal('View 1');
  });

  it('keeps the default preset deleted across reloads', () => {
    const view = createView();
    view.handlePresetDelete(DEFAULT_STATS_VIEW_PRESET_ID);

    expect(view.state.presets).to.deep.equal([]);
    expect(uiStateService.getSetting('statsViewPresets')).to.deep.equal([]);

    const reloaded = createView();
    expect(reloaded.state.presets).to.deep.equal([]);
  });
});
