import { expect } from 'chai';
import { getFilteredRows } from '../../src/components/common/table';
import { resolveDateShortcut } from '../../src/utils/date-filter-shortcuts';


describe('date shortcut range filtering', () => {
  const columns = [
    {
      key: 'formattedDate',
      label: 'Date',
      sortingKey: 'dateNum',
      filter: { type: 'range', format: 'date' }
    }
  ];

  it('resolves the active date shortcut when filtering', () => {
    const yearSoFar = resolveDateShortcut('thisYearSoFar');
    const rows = [
      { id: 1, dateNum: yearSoFar.from },
      { id: 2, dateNum: yearSoFar.to },
      { id: 3, dateNum: yearSoFar.to + 1 },
      { id: 4, dateNum: null }
    ];

    const result = getFilteredRows(rows, columns, {
      formattedDate: { shortcut: 'thisYearSoFar' }
    });

    expect(result.map(row => row.id)).to.deep.equal([1, 2]);
  });

  it('resolves last year independently of the current date', () => {
    const lastYear = resolveDateShortcut('lastYear');
    const rows = [
      { id: 1, dateNum: lastYear.from },
      { id: 2, dateNum: lastYear.to },
      { id: 3, dateNum: lastYear.to + 1 }
    ];

    const result = getFilteredRows(rows, columns, {
      formattedDate: { shortcut: 'lastYear' }
    });

    expect(result.map(row => row.id)).to.deep.equal([1, 2]);
  });
});
