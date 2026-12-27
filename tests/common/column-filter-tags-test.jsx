/* eslint-disable no-unused-expressions, no-undef, array-bracket-spacing */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Chai from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
import ColumnFilter from '../../src/components/common/column-filter';
import { getFilteredRows } from '../../src/components/common/table';

Chai.use(sinonChai);


describe('tag column filtering', () => {
  const columns = [ {
    key: 'formattedTags',
    label: 'Tags',
    sortingKey: 'tags',
    defaultSortingDirection: true,
    filter: { type: 'tags' }
  } ];

  const rows = [
    { id: 1, tags: [ 'Coastal', 'Holiday' ] },
    { id: 2, tags: [ 'Vol biv' ] },
    { id: 3, tags: null }
  ];

  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('matches rows that contain any selected tag, case-insensitively', () => {
    expect(getFilteredRows(rows, columns, { formattedTags: [ 'coastal' ] }).map(row => row.id))
      .to.deep.equal([ 1 ]);
    expect(getFilteredRows(rows, columns, { formattedTags: [ 'COASTAL', 'vol biv' ] }).map(row => row.id))
      .to.deep.equal([ 1, 2 ]);
  });

  it('returns every row for the All filter', () => {
    expect(getFilteredRows(rows, columns, { formattedTags: 'All' })).to.deep.equal(rows);
  });

  it('lists the unique tags in the dropdown', () => {
    const { container } = render(
      <ColumnFilter
        column={columns[0]}
        rows={rows}
        value='All'
        onChange={() => {}}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));

    const labels = Array.from(container.querySelectorAll('.filter-option'))
      .map(option => option.textContent.trim());
    expect(labels).to.deep.equal([ 'All', 'Coastal', 'Holiday', 'Vol biv' ]);
  });

  it('toggles tags and emits the selected list', () => {
    const onChange = Sinon.spy();
    const { container } = render(
      <ColumnFilter
        column={columns[0]}
        rows={rows}
        value='All'
        onChange={onChange}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    const holiday = Array.from(container.querySelectorAll('.filter-option'))
      .find(option => option.textContent.trim() === 'Holiday');
    fireEvent.click(holiday);

    expect(onChange).to.have.been.calledWith('formattedTags', [ 'Holiday' ]);
  });

  it('removes a selected tag case-insensitively', () => {
    const onChange = Sinon.spy();
    const { container } = render(
      <ColumnFilter
        column={columns[0]}
        rows={rows}
        value={[ 'coastal' ]}
        onChange={onChange}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    const coastal = Array.from(container.querySelectorAll('.filter-option'))
      .find(option => option.textContent.trim() === 'Coastal');
    expect(coastal.classList.contains('active')).to.be.true;

    fireEvent.click(coastal);
    expect(onChange).to.have.been.calledWith('formattedTags', 'All');
  });

  it('searches the tag list', () => {
    const { container } = render(
      <ColumnFilter
        column={columns[0]}
        rows={rows}
        value='All'
        onChange={() => {}}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    fireEvent.change(container.querySelector('.filter-search-input'), { target: { value: 'holi' } });

    const labels = Array.from(container.querySelectorAll('.filter-option'))
      .map(option => option.textContent.trim());
    expect(labels).to.deep.equal([ 'All', 'Holiday' ]);
  });

  it('bulk-selects all currently shown tags without duplicating selections', () => {
    const onChange = Sinon.spy();
    const { container } = render(
      <ColumnFilter
        column={columns[0]}
        rows={rows}
        value={[ 'holiday' ]}
        onChange={onChange}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    fireEvent.change(container.querySelector('.filter-search-input'), { target: { value: 'a' } });
    fireEvent.click(container.querySelector('.filter-select-all'));

    expect(onChange).to.have.been.calledWith('formattedTags', [ 'holiday', 'Coastal' ]);
  });
});
