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


describe('text column filtering', () => {
  const columns = [ {
    key: 'notesText',
    label: 'Full notes',
    defaultSortingDirection: true,
    filter: { type: 'text' }
  } ];

  const rows = [
    { id: 1, notesText: 'Cloud street over the ridge' },
    { id: 2, notesText: 'Strong thermals' },
    { id: 3, notesText: '' },
    { id: 4, notesText: null },
    { id: 5, notesText: 'cloud STREET second' }
  ];

  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('matches rows that contain the text case-insensitively', () => {
    expect(getFilteredRows(rows, columns, { notesText: ' street ' }).map(row => row.id))
      .to.deep.equal([ 1, 5 ]);
    expect(getFilteredRows(rows, columns, { notesText: 'THERMALS' }).map(row => row.id))
      .to.deep.equal([ 2 ]);
    expect(getFilteredRows(rows, columns, { notesText: 'ridge' }).map(row => row.id))
      .to.deep.equal([ 1 ]);
  });

  it('returns every row for All, empty and whitespace filters', () => {
    expect(getFilteredRows(rows, columns, { notesText: 'All' })).to.deep.equal(rows);
    expect(getFilteredRows(rows, columns, { notesText: '' })).to.deep.equal(rows);
    expect(getFilteredRows(rows, columns, { notesText: '   ' })).to.deep.equal(rows);
    expect(getFilteredRows(rows, columns, { notesText: null })).to.deep.equal(rows);
    expect(getFilteredRows(rows, columns, { notesText: undefined })).to.deep.equal(rows);
  });

  it('matches against the sortingKey when one is configured', () => {
    const mappedColumns = [ {
      key: 'notesText',
      label: 'Full notes',
      sortingKey: 'rawNotes',
      filter: { type: 'text' }
    } ];
    const mappedRows = [
      { id: 1, notesText: 'display only', rawNotes: 'Cloud street' },
      { id: 2, notesText: 'Cloud street', rawNotes: 'display only' }
    ];

    expect(getFilteredRows(mappedRows, mappedColumns, { notesText: 'cloud' }).map(row => row.id))
      .to.deep.equal([ 1 ]);
  });

  it('renders a text input in the dropdown and emits typed values', () => {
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

    const input = container.querySelector('.filter-text-input');
    expect(input).to.be.ok;
    expect(input.value).to.equal('');

    fireEvent.change(input, { target: { value: 'cloud' } });
    expect(onChange).to.have.been.calledWith('notesText', 'cloud');

    onChange.resetHistory();
    fireEvent.change(input, { target: { value: '   ' } });
    expect(onChange).to.have.been.calledWith('notesText', 'All');
  });

  it('renders an inline text input and emits All when cleared', () => {
    const onChange = Sinon.spy();
    const { container } = render(
      <ColumnFilter
        column={columns[0]}
        rows={rows}
        value='ridge'
        onChange={onChange}
        isInline={true}
      />
    );

    const input = container.querySelector('.column-filter-inline .filter-text-input');
    expect(input).to.be.ok;
    expect(input.value).to.equal('ridge');

    fireEvent.change(input, { target: { value: '  ' } });
    expect(onChange).to.have.been.calledWith('notesText', 'All');
  });
});
