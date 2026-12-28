import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import FlightListView from '../../src/components/flight-views/flight-list-view';
import uiStateService from '../../src/services/ui-state-service';
import {
  CURRENT_PILOT_MARKER,
  DEFAULT_FLIGHT_LIST_PRESET_ID
} from '../../src/utils/flight-list-presets';


describe('FlightListView saved presets', () => {
  let originalPilot;

  const createView = ({ search = '', history } = {}) => {
    const view = new FlightListView({
      location: { pathname: '/flights', search },
      history: history || { replace: () => {} }
    });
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
    expect(view.state.presets[0].id).to.equal(DEFAULT_FLIGHT_LIST_PRESET_ID);
    expect(view.state.presets[0].name).to.equal('Me / This year');
    expect(view.state.presets[0].columnFilters).to.deep.equal({
      formattedDate: { shortcut: 'thisYearSoFar' },
      pilotName: [ CURRENT_PILOT_MARKER ]
    });
    expect(view.state.presets[0].scope).to.equal('own');
    expect(view.state.presets[0].groupId).to.equal(null);
    expect(uiStateService.getSetting('flightListPresets')).to.deep.equal(view.state.presets);
  });

  it('applies a preset and restores columns, order and resolved filters', () => {
    uiStateService.setSetting('flightListFilters', { siteName: [ 'Old site' ] });
    uiStateService.setSetting('flightListHiddenColumns', [ 'formattedAltitude' ]);
    uiStateService.setSetting('flightListColumnOrder', [ 'siteName' ]);
    const historyReplace = Sinon.spy();
    const view = createView({
      search: '?siteName=Alpha',
      history: { replace: historyReplace }
    });

    view.handlePresetApply(DEFAULT_FLIGHT_LIST_PRESET_ID);

    expect(view.state.columnFilters).to.deep.equal({
      formattedDate: { shortcut: 'thisYearSoFar' },
      pilotName: [ 'Pilot One' ]
    });
    expect(view.state.hiddenColumns).to.equal(null);
    expect(view.state.columnOrder).to.deep.equal([]);
    expect(view.state.activePresetId).to.equal(DEFAULT_FLIGHT_LIST_PRESET_ID);
    expect(uiStateService.getSetting('flightListFilters')).to.deep.equal(view.state.columnFilters);
    expect(uiStateService.getSetting('flightListHiddenColumns')).to.equal(null);
    expect(uiStateService.getSetting('flightListColumnOrder')).to.deep.equal([]);
    expect(uiStateService.getSetting('flightListActivePreset')).to.equal(DEFAULT_FLIGHT_LIST_PRESET_ID);
    expect(historyReplace.calledOnceWithExactly({
      pathname: '/flights',
      search: ''
    })).to.equal(true);
  });

  it('clears the active preset marker after a manual view change', () => {
    const view = createView();
    view.handlePresetApply(DEFAULT_FLIGHT_LIST_PRESET_ID);

    view.handleColumnFilterChange('siteName', [ 'Beta' ]);
    expect(view.state.activePresetId).to.equal(null);
    expect(uiStateService.getSetting('flightListActivePreset')).to.equal(null);

    view.handleHiddenColumnsChange([ 'formattedAltitude' ]);
    expect(view.state.activePresetId).to.equal(null);
  });

  it('saves, updates and deletes presets with the current view', () => {
    const view = createView();
    view.handleColumnFilterChange('siteName', [ 'Beta' ]);
    view.handleHiddenColumnsChange([ 'formattedAltitude' ]);
    view.handleColumnOrderChange(['siteName', 'formattedDate']);

    view.handlePresetSave('  My view  ');

    expect(view.state.presets).to.have.lengthOf(2);
    const saved = view.state.presets[1];
    expect(saved.name).to.equal('My view');
    expect(saved.id).to.equal('flight-list-preset-1');
    expect(saved.hiddenColumns).to.deep.equal([ 'formattedAltitude' ]);
    expect(saved.columnOrder).to.deep.equal(['siteName', 'formattedDate']);
    expect(saved.columnFilters).to.deep.equal({ siteName: [ 'Beta' ] });
    expect(view.state.activePresetId).to.equal(saved.id);
    expect(uiStateService.getSetting('flightListPresets')).to.deep.equal(view.state.presets);

    view.handleColumnFilterChange('siteName', [ 'Gamma' ]);
    view.handleHiddenColumnsChange([]);
    view.handlePresetUpdate(saved.id);

    const updated = view.state.presets.find(preset => preset.id === saved.id);
    expect(updated.name).to.equal('My view');
    expect(updated.hiddenColumns).to.deep.equal([]);
    expect(updated.columnFilters).to.deep.equal({ siteName: [ 'Gamma' ] });
    expect(view.state.activePresetId).to.equal(saved.id);

    view.handlePresetDelete(saved.id);
    expect(view.state.presets.map(preset => preset.id)).to.deep.equal([ DEFAULT_FLIGHT_LIST_PRESET_ID ]);
    expect(view.state.activePresetId).to.equal(null);
  });

  it('generates a default name when saving without one', () => {
    const view = createView();
    view.handlePresetSave('   ');

    expect(view.state.presets[1].name).to.equal('View 1');
  });

  it('keeps the default preset deleted across reloads', () => {
    const view = createView();
    view.handlePresetDelete(DEFAULT_FLIGHT_LIST_PRESET_ID);

    expect(view.state.presets).to.deep.equal([]);
    expect(uiStateService.getSetting('flightListPresets')).to.deep.equal([]);

    const reloaded = createView();
    expect(reloaded.state.presets).to.deep.equal([]);
  });
});
