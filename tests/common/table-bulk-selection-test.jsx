/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import Table from '../../src/components/common/table';


describe('Table bulk selection', () => {
  const columns = [
    { key: 'name', label: 'Name', defaultSortingDirection: true }
  ];
  const rows = [
    { id: 1, name: 'Alpha', selectable: true },
    { id: 2, name: 'Beta', selectable: false },
    { id: 3, name: 'Gamma', selectable: true }
  ];

  afterEach(() => {
    cleanup();
  });

  it('toggles rows and select-all for selectable rows without opening them', () => {
    const onRowClick = Sinon.spy();
    const onSelectionChange = Sinon.spy();
    const { container } = render(
      <Table
        columns={columns}
        rows={rows}
        initialSortingField='name'
        onRowClick={onRowClick}
        onSelectionChange={onSelectionChange}
        isBulkMode={true}
        selectedIds={[]}
        isRowSelectable={row => row.selectable}
      />
    );

    const bodyRows = container.querySelectorAll('tbody tr');
    fireEvent.click(bodyRows[0]);

    expect(onSelectionChange.calledWith([ 1 ])).to.equal(true);
    expect(onRowClick.called).to.equal(false);

    fireEvent.click(bodyRows[1]);
    expect(onSelectionChange.callCount).to.equal(1);

    const selectAll = container.querySelector('thead input[type="checkbox"]');
    fireEvent.click(selectAll);
    expect(onSelectionChange.secondCall.args[0]).to.deep.equal([1, 3]);
  });

  it('clears selectable visible rows when they are all selected', () => {
    const onSelectionChange = Sinon.spy();
    const { container } = render(
      <Table
        columns={columns}
        rows={rows}
        initialSortingField='name'
        onSelectionChange={onSelectionChange}
        isBulkMode={true}
        selectedIds={[ 1 ]}
        isRowSelectable={row => row.selectable}
      />
    );

    const selectAll = container.querySelector('thead input[type="checkbox"]');
    expect(selectAll.checked).to.equal(false);

    fireEvent.click(selectAll);
    expect(onSelectionChange.firstCall.args[0]).to.deep.equal([1, 3]);

    cleanup();
    const second = render(
      <Table
        columns={columns}
        rows={rows}
        initialSortingField='name'
        onSelectionChange={onSelectionChange}
        isBulkMode={true}
        selectedIds={[1, 3]}
        isRowSelectable={row => row.selectable}
      />
    );
    fireEvent.click(second.container.querySelector('thead input[type="checkbox"]'));
    expect(onSelectionChange.secondCall.args[0]).to.deep.equal([]);
  });
});
