import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import FlightModel from '../../src/models/flight';
import SiteListView from '../../src/components/site-views/site-list-view';
import { getFilteredRows } from '../../src/components/common/table';
import uiStateService from '../../src/services/ui-state-service';


describe('SiteList flown-by-me filter', () => {
  let originalPilot;

  beforeEach(() => {
    uiStateService.reset();
    originalPilot = dataService.store.pilot;
    dataService.store.pilot = {
      id: 1,
      userName: 'Pilot One',
      email: 'pilot@example.com'
    };
  });

  afterEach(() => {
    uiStateService.reset();
    dataService.store.pilot = originalPilot;
    Sinon.restore();
  });

  function createViewWithSites() {
    const view = new SiteListView();
    view.state.items = [
      { id: 1, name: 'Flown site', launchAltitude: 1000, launchType: 'foot', tags: [] },
      { id: 2, name: 'Unflown site', launchAltitude: 500, launchType: 'winch', tags: [] },
      { id: 3, name: 'Unassigned site', launchAltitude: 300, launchType: 'foot', tags: [] }
    ];
    Sinon.stub(FlightModel, 'getFlightsByPilot').returns([
      { id: 10, siteId: 1 },
      { id: 11, siteId: 1 },
      { id: 12, siteId: null }
    ]);
    return view;
  }

  it('derives flown state from the current pilot flights', () => {
    const view = createViewWithSites();
    const rows = view.getRows();

    expect(rows.map(row => [row.id, row.flownByMe])).to.deep.equal([
      [1, 'Flown'],
      [2, 'Not flown'],
      [3, 'Not flown']
    ]);
  });

  it('filters sites to flown or not flown', () => {
    const view = createViewWithSites();
    const column = view.getColumns().find(item => item.key === 'flownByMe');

    expect(getFilteredRows(view.getRows(), [ column ], { flownByMe: 'Flown' })
      .map(row => row.id)).to.deep.equal([ 1 ]);
    expect(getFilteredRows(view.getRows(), [ column ], { flownByMe: 'Not flown' })
      .map(row => row.id)).to.deep.equal([2, 3]);
    expect(getFilteredRows(view.getRows(), [ column ], { flownByMe: 'All' })
      .map(row => row.id)).to.deep.equal([1, 2, 3]);
  });

  it('keeps the flown filter column hidden by default', () => {
    const view = createViewWithSites();

    expect(view.getHiddenColumns()).to.include('flownByMe');
  });
});
