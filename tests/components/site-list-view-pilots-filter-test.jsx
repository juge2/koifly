import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import SiteListView from '../../src/components/site-views/site-list-view';
import SiteModel from '../../src/models/site';
import { getFilteredRows } from '../../src/components/common/table';
import uiStateService from '../../src/services/ui-state-service';


describe('SiteList pilots and start count columns', () => {
  beforeEach(() => {
    uiStateService.reset();
  });

  afterEach(() => {
    uiStateService.reset();
  });

  function createViewWithSites() {
    const view = new SiteListView();
    view.state.items = [
      {
        id: 1,
        name: 'Flown site',
        launchAltitude: 1000,
        launchType: 'foot',
        tags: [],
        pilotNames: ['Alice', 'Bob'],
        startCountAll: 5,
        startCountMy: 2
      },
      {
        id: 2,
        name: 'Unflown site',
        launchAltitude: 500,
        launchType: 'winch',
        tags: [],
        pilotNames: [],
        startCountAll: 0,
        startCountMy: 0
      },
      {
        id: 3,
        name: 'Other pilot site',
        launchAltitude: 300,
        launchType: 'foot',
        tags: [],
        pilotNames: [ 'Carol' ],
        startCountAll: 1,
        startCountMy: 0
      }
    ];
    return view;
  }

  it('builds pilot lists and start counts for rows', () => {
    const view = createViewWithSites();
    const rows = view.getRows();

    expect(rows.map(row => [
      row.id,
      row.pilots,
      row.pilotNames,
      row.startCountAll,
      row.startCountMy
    ])).to.deep.equal([
      [1, 'Alice, Bob', ['Alice', 'Bob'], 5, 2],
      [2, '', [], 0, 0],
      [3, 'Carol', [ 'Carol' ], 1, 0]
    ]);
  });

  it('filters sites by any selected pilot, case-insensitively', () => {
    const view = createViewWithSites();
    const column = view.getColumns().find(item => item.key === 'pilots');

    expect(getFilteredRows(view.getRows(), [ column ], { pilots: [ 'bob' ] })
      .map(row => row.id)).to.deep.equal([ 1 ]);
    expect(getFilteredRows(view.getRows(), [ column ], { pilots: ['ALICE', 'carol'] })
      .map(row => row.id)).to.deep.equal([1, 3]);
    expect(getFilteredRows(view.getRows(), [ column ], { pilots: 'All' })
      .map(row => row.id)).to.deep.equal([1, 2, 3]);
  });

  it('filters sites by start counts', () => {
    const view = createViewWithSites();
    const allColumn = view.getColumns().find(item => item.key === 'startCountAll');
    const myColumn = view.getColumns().find(item => item.key === 'startCountMy');

    expect(getFilteredRows(view.getRows(), [ allColumn ], { startCountAll: { from: '2', to: '5' } })
      .map(row => row.id)).to.deep.equal([ 1 ]);
    expect(getFilteredRows(view.getRows(), [ allColumn ], { startCountAll: { from: '', to: '0' } })
      .map(row => row.id)).to.deep.equal([ 2 ]);
    expect(getFilteredRows(view.getRows(), [ myColumn ], { startCountMy: { from: '1', to: '' } })
      .map(row => row.id)).to.deep.equal([ 1 ]);
  });

  it('replaces the flown-by-me column and keeps new columns hidden by default', () => {
    const view = createViewWithSites();
    const columnKeys = view.getColumns().map(column => column.key);
    const hiddenColumns = view.getHiddenColumns();

    expect(columnKeys).to.not.include('flownByMe');
    expect(columnKeys).to.include('pilots');
    expect(columnKeys).to.include('startCountAll');
    expect(columnKeys).to.include('startCountMy');
    expect(hiddenColumns).to.include('pilots');
    expect(hiddenColumns).to.include('startCountAll');
    expect(hiddenColumns).to.include('startCountMy');
  });

  it('reads site stats from the server-provided store', () => {
    const originalSites = dataService.store.sites;
    const originalSiteStats = dataService.store.siteStats;
    dataService.store.sites = {
      1: { id: 1, name: 'Alpha', launchAltitude: 900, launchType: 'foot', tags: [] }
    };
    dataService.store.siteStats = {
      1: {
        id: 1,
        pilotNames: ['Bob', 'Alice'],
        startCountAll: 4,
        startCountMy: 1
      }
    };

    const output = SiteModel.getListOutput();

    expect(output[0].pilotNames).to.deep.equal(['Bob', 'Alice']);
    expect(output[0].startCountAll).to.equal(4);
    expect(output[0].startCountMy).to.equal(1);

    dataService.store.sites = originalSites;
    dataService.store.siteStats = originalSiteStats;
  });
});
