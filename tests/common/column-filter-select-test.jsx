import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import ColumnFilter from '../../src/components/common/column-filter';


describe('select column filter bulk actions', () => {
  const column = {
    key: 'siteName',
    label: 'Site',
    defaultSortingDirection: true,
    filter: { type: 'select' }
  };
  const rows = [
    { id: 1, siteName: 'Alpha' },
    { id: 2, siteName: 'Alpine' },
    { id: 3, siteName: 'Beta' }
  ];

  afterEach(cleanup);

  it('selects all currently shown options matching the search', () => {
    const onChange = Sinon.spy();
    const { container } = render(
      <ColumnFilter column={column} rows={rows} value={[ 'Beta' ]} onChange={onChange} />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    const search = container.querySelector('.filter-search-input');
    fireEvent.change(search, { target: { value: 'alp' } });
    fireEvent.click(container.querySelector('.filter-select-all'));

    expect(onChange.calledOnceWithExactly('siteName', ['Beta', 'Alpha', 'Alpine']))
      .to.equal(true);
  });

  it('disables the bulk action when all shown options are already selected', () => {
    const { container } = render(
      <ColumnFilter
        column={column}
        rows={rows}
        value={['Alpha', 'Alpine']}
        onChange={() => {}}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    fireEvent.change(container.querySelector('.filter-search-input'), { target: { value: 'alp' } });

    expect(container.querySelector('.filter-select-all').disabled).to.equal(true);
  });

  it('includes the current pilot option when it is shown', () => {
    const onChange = Sinon.spy();
    const pilotColumn = {
      key: 'pilotName',
      label: 'Pilot',
      defaultSortingDirection: true,
      filter: { type: 'select' }
    };
    const pilotRows = [
      { id: 1, pilotName: 'Me Pilot' },
      { id: 2, pilotName: 'Other Pilot' }
    ];
    const { container } = render(
      <ColumnFilter
        column={pilotColumn}
        rows={pilotRows}
        value='All'
        currentPilotName='Me Pilot'
        onChange={onChange}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    fireEvent.click(container.querySelector('.filter-select-all'));

    expect(onChange.calledOnceWithExactly('pilotName', ['Me Pilot', 'Other Pilot']))
      .to.equal(true);
  });
});
