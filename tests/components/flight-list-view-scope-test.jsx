/* eslint-disable no-unused-expressions */
import { cleanup, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import FlightListView from '../../src/components/flight-views/flight-list-view';
import GroupModel from '../../src/models/group';
import navigationService from '../../src/services/navigation-service';
import { getFilteredRows } from '../../src/components/common/table';
import uiStateService from '../../src/services/ui-state-service';
import {
  DEFAULT_FLIGHT_LIST_PRESET_ID
} from '../../src/utils/flight-list-presets';


function flushPromises() {
  return new Promise(resolve => setTimeout(resolve, 0));
}


function sharedFlight(overrides = {}) {
  return Object.assign({
    id: 10,
    pilotId: 2,
    pilotName: 'Bob',
    siteId: 3,
    siteName: 'Alpha',
    site: {
      id: 3,
      name: 'Alpha',
      launchAltitude: 500,
      visibility: 'private'
    },
    gliderName: 'Wing',
    date: '2026-01-02',
    time: null,
    altitude: 1500,
    maxAltitude: 1500,
    minAltitude: 900,
    airtime: 60,
    xcDistance: 10,
    tags: [],
    visibility: 'groups',
    groupIds: [ 5 ]
  }, overrides);
}


function createStorage() {
  const data = {};
  return {
    getItem: key => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
    removeItem: key => {
      delete data[key];
    }
  };
}


describe('FlightListView sharing scopes', () => {
  let originalPilot;
  let originalLocalStorage;

  const createView = () => {
    const view = new FlightListView({
      location: { pathname: '/flights', search: '' },
      history: { replace: () => {} }
    });
    view.setState = updater => {
      const changes = typeof updater === 'function' ? updater(view.state) : updater;
      view.state = Object.assign({}, view.state, changes);
    };
    return view;
  };

  beforeEach(() => {
    uiStateService.reset();
    originalLocalStorage = global.localStorage;
    global.localStorage = createStorage();
    originalPilot = dataService.store.pilot;
    dataService.store.pilot = {
      id: 1,
      userName: 'Alice',
      email: 'alice@example.com',
      altitudeUnit: 'meters',
      distanceUnit: 'kilometers'
    };
  });

  afterEach(() => {
    cleanup();
    uiStateService.reset();
    global.localStorage = originalLocalStorage;
    dataService.store.pilot = originalPilot;
    Sinon.restore();
  });

  it('lazy-loads shared flights only after selecting a shared scope', async () => {
    const fetchStub = Sinon.stub(dataService, 'fetchSharedFlights').resolves({
      flights: [
        sharedFlight({ id: 10 }),
        sharedFlight({
          id: 11,
          pilotId: 3,
          pilotName: 'Carol',
          groupIds: [ 6 ]
        })
      ]
    });
    Sinon.stub(GroupModel, 'loadList').resolves({
      groups: [
        { id: 5, name: 'Club' },
        { id: 6, name: 'Friends' }
      ]
    });
    const view = createView();

    expect(view.state.scope).to.equal('own');
    expect(fetchStub.called).to.equal(false);

    view.handleScopeChange('groups');
    await flushPromises();

    expect(fetchStub.calledOnceWithExactly({ scope: 'groups' })).to.equal(true);
    expect(view.state.groups).to.have.lengthOf(2);
    expect(view.state.sharedFlightsByScope.groups).to.have.lengthOf(2);
    expect(view.getDisplayItems().map(item => item.id)).to.deep.equal([10, 11]);
    expect(view.getDisplayItems()[0].pilotName).to.equal('Bob');
    expect(view.getDisplayItems()[0].siteName).to.equal('Alpha');
    expect(view.getDisplayItems()[0].gliderName).to.equal('Wing');
    expect(view.getDisplayItems()[0].altitudeAboveLaunch).to.equal(1000);
  });

  it('filters shared flights by group', async () => {
    Sinon.stub(dataService, 'fetchSharedFlights').resolves({
      flights: [
        sharedFlight({ id: 10, pilotId: 2, groupIds: [ 5 ] }),
        sharedFlight({ id: 11, pilotId: 3, pilotName: 'Carol', groupIds: [ 6 ] })
      ]
    });
    Sinon.stub(GroupModel, 'loadList').resolves({
      groups: [{ id: 5, name: 'Club' }, { id: 6, name: 'Friends' }]
    });
    const view = createView();
    view.handleScopeChange('groups');
    await flushPromises();

    view.handleSharedGroupChange({ target: { value: '5' } });
    expect(view.state.columnFilters.groups).to.deep.equal([ 'Club' ]);
    expect(view.state.groupId).to.equal(5);
    const rows = view.getRows();
    const columns = view.getColumns();
    expect(getFilteredRows(rows, columns, view.state.columnFilters).map(row => row.id))
      .to.deep.equal([ 10 ]);

    view.handleSharedGroupChange({ target: { value: '' } });
    expect(view.state.columnFilters.groups).to.equal('All');
    expect(getFilteredRows(rows, columns, view.state.columnFilters).map(row => row.id))
      .to.deep.equal([10, 11]);
  });

  it('renders scope tabs and scope-specific filters', async () => {
    Sinon.stub(dataService, 'fetchSharedFlights').resolves({ flights: [] });
    Sinon.stub(GroupModel, 'loadList').resolves({
      groups: [ { id: 5, name: 'Club' } ]
    });
    const view = createView();
    view.handleScopeChange('groups');
    await flushPromises();

    const { container, getByText } = render(view.renderScopeBar());
    expect(getByText('Own')).to.be.ok;
    expect(getByText('Groups')).to.be.ok;
    expect(getByText('Public')).to.be.ok;
    expect(container.querySelector('select[aria-label="Filter by group"]')).to.be.ok;
    expect(container.querySelector('select[aria-label="Filter by pilot"]')).to.equal(null);
  });

  it('opens shared flight rows in the detail view and remembers list order', () => {
    const goToItemView = Sinon.stub(navigationService, 'goToItemView');
    localStorage.removeItem('koifly-last-flight-list');
    const view = createView();
    view.state.scope = 'groups';

    view.handleRowClick(10, [11, 10, 12]);

    expect(goToItemView.calledOnceWithExactly('flight', 10)).to.equal(true);
    expect(JSON.parse(localStorage.getItem('koifly-last-flight-list')))
      .to.deep.equal([11, 10, 12]);
  });

  it('remembers the displayed overview list order for own flights', () => {
    const goToItemView = Sinon.stub(navigationService, 'goToItemView');
    localStorage.removeItem('koifly-last-flight-list');
    const view = createView();
    view.state.scope = 'own';

    view.handleRowClick(10, [12, 10, 11]);

    expect(goToItemView.calledOnceWithExactly('flight', 10)).to.equal(true);
    expect(JSON.parse(localStorage.getItem('koifly-last-flight-list')))
      .to.deep.equal([12, 10, 11]);
  });

  it('saves, applies and persists scope filters through views', async () => {
    Sinon.stub(dataService, 'fetchSharedFlights').resolves({ flights: [] });
    Sinon.stub(GroupModel, 'loadList').resolves({
      groups: [ { id: 5, name: 'Club' } ]
    });
    const view = createView();
    view.handleScopeChange('groups');
    view.handleSharedGroupChange({ target: { value: '5' } });
    await flushPromises();

    view.handlePresetSave('Group view');
    const saved = view.state.presets[view.state.presets.length - 1];
    expect(saved.scope).to.equal('groups');
    expect(saved.groupId).to.equal(5);

    view.handlePresetApply(DEFAULT_FLIGHT_LIST_PRESET_ID);
    expect(view.state.scope).to.equal('own');
    expect(view.state.groupId).to.equal(null);

    view.handlePresetApply(saved.id);
    expect(view.state.scope).to.equal('groups');
    expect(view.state.groupId).to.equal(5);
    expect(uiStateService.getSetting('flightListScope')).to.equal('groups');
    expect(uiStateService.getSetting('flightListGroupId')).to.equal(5);
  });
});
