import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import ColumnFilter from '../../src/components/common/column-filter';
import { getFilteredRows } from '../../src/components/common/table';
import GliderListView from '../../src/components/glider-views/glider-list-view';


describe('GliderList inspection due filter', () => {
  afterEach(cleanup);

  function createRowsAndColumn() {
    const view = new GliderListView();
    view.state = {
      items: [
        { id: 1, name: 'Due glider', inspectionDue: true, trueAirtime: 0 },
        { id: 2, name: 'OK glider', inspectionDue: false, trueAirtime: 0 }
      ]
    };
    const column = view.getColumns().find(c => c.key === 'formattedInspectionDue');
    const rows = view.getRows();
    return { column, rows };
  }

  it('shows readable Due and Not due options', () => {
    const { column, rows } = createRowsAndColumn();
    const { container } = render(
      <ColumnFilter column={column} rows={rows} value='All' onChange={() => {}} />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));

    const labels = Array.from(container.querySelectorAll('.filter-option'))
      .map(option => option.textContent.trim());
    expect(labels).to.deep.equal(['All', 'Due', 'Not due']);
  });

  it('filters by the readable inspection status', () => {
    const { column, rows } = createRowsAndColumn();
    const columns = [ column ];

    expect(
      getFilteredRows(rows, columns, { formattedInspectionDue: [ 'Due' ] }).map(row => row.id)
    ).to.deep.equal([ 1 ]);
    expect(
      getFilteredRows(rows, columns, { formattedInspectionDue: [ 'Not due' ] }).map(row => row.id)
    ).to.deep.equal([ 2 ]);
  });
});
