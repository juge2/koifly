import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import FlightListView from '../../src/components/flight-views/flight-list-view';
import GroupModel from '../../src/models/group';
import { getFilteredRows } from '../../src/components/common/table';
import uiStateService from '../../src/services/ui-state-service';


describe('FlightListView visibility and groups columns', () => {
  let originalPilot;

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

  const addFlights = view => {
    view.state.groups = [
      { id: 5, name: 'Club' },
      { id: 6, name: 'Friends' }
    ];
    view.state.items = [
      {
        id: 1,
        date: '2026-01-01',
        time: null,
        airtime: 60,
        altitude: 1000,
        visibility: 'me',
        groupIds: [],
        tags: []
      },
      {
        id: 2,
        date: '2026-01-02',
        time: null,
        airtime: 90,
        altitude: 1200,
        visibility: 'groups',
        groupIds: [5, 6],
        tags: []
      },
      {
        id: 3,
        date: '2026-01-03',
        time: null,
        airtime: 120,
        altitude: 1400,
        visibility: 'public',
        groupIds: [],
        tags: []
      }
    ];
  };

  beforeEach(() => {
    uiStateService.reset();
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
    uiStateService.reset();
    dataService.store.pilot = originalPilot;
    Sinon.restore();
  });

  it('adds hidden visibility and groups columns with readable values', () => {
    const view = createView();
    addFlights(view);
    const rows = view.getRows();
    const hiddenColumns = view.getHiddenColumns();

    expect(view.getColumns().map(column => column.key)).to.include.members(['visibility', 'groups']);
    expect(hiddenColumns).to.include('visibility');
    expect(hiddenColumns).to.include('groups');
    expect(rows.map(row => [
      row.id,
      row.visibilityLabel,
      row.groupNames,
      row.groups
    ])).to.deep.equal([
      [1, 'Me only', [], ''],
      [2, 'Groups', ['Club', 'Friends'], 'Club, Friends'],
      [3, 'Public', [], '']
    ]);
  });

  it('filters by visibility and group names through the column filters', () => {
    const view = createView();
    addFlights(view);
    const rows = view.getRows();
    const columns = view.getColumns();

    expect(getFilteredRows(rows, columns, { visibility: [ 'Groups' ] }).map(row => row.id))
      .to.deep.equal([ 2 ]);
    expect(getFilteredRows(rows, columns, { groups: [ 'Friends' ] }).map(row => row.id))
      .to.deep.equal([ 2 ]);
    expect(getFilteredRows(rows, columns, { visibility: [ 'Public' ], groups: [ 'Club' ] }))
      .to.deep.equal([]);
  });

  it('turns scope tabs and the group dropdown into column filter shortcuts', async () => {
    Sinon.stub(dataService, 'fetchSharedFlights').resolves({ flights: [] });
    Sinon.stub(GroupModel, 'loadList').resolves({
      groups: [
        { id: 5, name: 'Club' },
        { id: 6, name: 'Friends' }
      ]
    });
    const view = createView();

    view.handleScopeChange('groups');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(view.state.columnFilters.visibility).to.deep.equal([ 'Groups' ]);
    expect(view.state.columnFilters.groups).to.equal('All');

    view.handleSharedGroupChange({ target: { value: '5' } });
    expect(view.state.columnFilters.visibility).to.deep.equal([ 'Groups' ]);
    expect(view.state.columnFilters.groups).to.deep.equal([ 'Club' ]);
    expect(view.state.groupId).to.equal(5);

    view.handleSharedGroupChange({ target: { value: '5' } });
    expect(view.state.columnFilters.groups).to.equal('All');
    expect(view.state.groupId).to.equal(null);

    view.handleScopeChange('public');
    expect(view.state.columnFilters.visibility).to.deep.equal([ 'Public' ]);
    expect(view.state.columnFilters.groups).to.equal('All');

    view.handleScopeChange('own');
    expect(view.state.columnFilters.visibility).to.deep.equal([ 'Me only' ]);
    expect(view.state.columnFilters.groups).to.equal('All');

    view.handleScopeChange('own');
    expect(view.state.columnFilters.visibility).to.equal('All');
    expect(view.state.columnFilters.groups).to.equal('All');
    expect(view.state.scope).to.equal('own');
    expect(view.state.groupId).to.equal(null);
  });

  it('deactivates an active scope tab and removes its filter', async () => {
    Sinon.stub(dataService, 'fetchSharedFlights').resolves({ flights: [] });
    Sinon.stub(GroupModel, 'loadList').resolves({
      groups: [ { id: 5, name: 'Club' } ]
    });
    const view = createView();

    view.handleScopeChange('groups');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(view.isScopeShortcutActive('groups')).to.equal(true);

    view.handleScopeChange('groups');
    expect(view.isScopeShortcutActive('groups')).to.equal(false);
    expect(view.state.scope).to.equal('own');
    expect(view.state.columnFilters.visibility).to.equal('All');
    expect(view.state.columnFilters.groups).to.equal('All');
  });

  it('keeps the current scope and data when the visibility column filter changes', () => {
    const fetchStub = Sinon.stub(dataService, 'fetchSharedFlights').resolves({ flights: [] });
    const view = createView();
    addFlights(view);

    view.handleColumnFilterChange('visibility', [ 'Public' ]);
    expect(view.state.scope).to.equal('own');
    expect(view.state.columnFilters.visibility).to.deep.equal([ 'Public' ]);
    expect(fetchStub.called).to.equal(false);
    expect(view.getRows().map(row => row.id)).to.deep.equal([1, 2, 3]);

    view.handleColumnFilterChange('visibility', 'All');
    expect(view.state.scope).to.equal('own');
    expect(view.state.columnFilters.visibility).to.equal('All');
    expect(fetchStub.called).to.equal(false);
    expect(view.getRows().map(row => row.id)).to.deep.equal([1, 2, 3]);
  });
});
