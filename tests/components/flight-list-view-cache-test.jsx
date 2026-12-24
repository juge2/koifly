import { expect } from 'chai';
import Sinon from 'sinon';
import FlightListView from '../../src/components/flight-views/flight-list-view';
import uiStateService from '../../src/services/ui-state-service';


describe('FlightListView render caches', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('reuses formatted rows, columns and ordered columns until inputs change', () => {
    Sinon.stub(uiStateService, 'getSetting').callsFake((key, defaultValue) => defaultValue);
    const view = new FlightListView({
      location: { search: '' },
      history: { replace: () => {} }
    });
    view.state.items = [
      {
        id: 1,
        date: '2026-01-02',
        time: null,
        airtime: 60,
        tags: []
      }
    ];

    const columns = view.getColumns();
    expect(view.getColumns()).to.equal(columns);
    const orderedColumns = view.getOrderedColumns();
    expect(view.getOrderedColumns()).to.equal(orderedColumns);
    const rows = view.getRows();
    expect(view.getRows()).to.equal(rows);

    view.state.items = [
      {
        id: 2,
        date: '2026-02-03',
        time: null,
        airtime: 90,
        tags: []
      }
    ];
    const nextRows = view.getRows();
    expect(nextRows).to.not.equal(rows);
    expect(nextRows[0].id).to.equal(2);
  });
});
