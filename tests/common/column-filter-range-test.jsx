import { expect } from 'chai';
import { getFilteredRows } from '../../src/components/common/table';


describe('range column filtering', () => {
  const columns = [
    {
      key: 'formattedTowClimb',
      label: 'Tow climb',
      sortingKey: 'towClimb',
      filter: { type: 'range' }
    },
    {
      key: 'formattedTowTime',
      label: 'Tow time',
      sortingKey: 'towTime',
      filter: { type: 'range' }
    }
  ];
  const rows = [
    { id: 1, towClimb: 250, towTime: 40 },
    { id: 2, towClimb: 0, towTime: 0 },
    { id: 3, towClimb: null, towTime: null },
    { id: 4, towClimb: undefined, towTime: undefined }
  ];

  it('excludes non-tow flights when tow filters are active', () => {
    expect(
      getFilteredRows(rows, columns, {
        formattedTowClimb: { from: '1', to: '' },
        formattedTowTime: { from: '1', to: '' }
      }).map(row => row.id)
    ).to.deep.equal([ 1 ]);
  });

  it('excludes missing values for any active range filter', () => {
    expect(
      getFilteredRows(rows, columns, {
        formattedTowClimb: { from: '0', to: '250' }
      }).map(row => row.id)
    ).to.deep.equal([1, 2]);
  });

  it('keeps all rows when the range filter is inactive', () => {
    expect(getFilteredRows(rows, columns, {}).map(row => row.id))
      .to.deep.equal([1, 2, 3, 4]);
    expect(
      getFilteredRows(rows, columns, {
        formattedTowClimb: { from: '', to: '' }
      }).map(row => row.id)
    ).to.deep.equal([1, 2, 3, 4]);
  });
});
