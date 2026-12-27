import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import ColumnFilter from '../../src/components/common/column-filter';
import { resolveDateShortcut } from '../../src/utils/date-filter-shortcuts';


describe('ColumnFilter date shortcuts', () => {
  afterEach(cleanup);

  const column = {
    key: 'formattedDate',
    label: 'Date',
    sortingKey: 'dateNum',
    defaultSortingDirection: false,
    filter: { type: 'range', format: 'date' }
  };
  const rows = [
    { id: 1, dateNum: 20250115 },
    { id: 2, dateNum: 20260615 },
    { id: 3, dateNum: 20261220 }
  ];

  it('emits a dynamic shortcut value when a shortcut is clicked', () => {
    const onChange = Sinon.spy();
    const { container } = render(
      <ColumnFilter column={column} rows={rows} value='All' onChange={onChange} />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    const buttons = Array.from(container.querySelectorAll('.filter-date-shortcut'));
    expect(buttons.map(button => button.textContent.trim())).to.deep.equal([
      'This year so far',
      'One year',
      '6 months',
      'Last year'
    ]);

    fireEvent.click(buttons[0]);

    expect(onChange.calledOnceWithExactly('formattedDate', { shortcut: 'thisYearSoFar' }))
      .to.equal(true);
  });

  it('shows the resolved dates and highlights the active shortcut', () => {
    const resolved = resolveDateShortcut('thisYearSoFar');
    const { container } = render(
      <ColumnFilter
        column={column}
        rows={rows}
        value={{ shortcut: 'thisYearSoFar' }}
        onChange={() => {}}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));

    const active = container.querySelector('.filter-date-shortcut.active');
    expect(active.textContent.trim()).to.equal('This year so far');

    const inputs = container.querySelectorAll('input[type="date"]');
    const toIso = value => {
      const text = String(value);
      return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
    };
    expect(inputs[0].value).to.equal(toIso(resolved.from));
    expect(inputs[1].value).to.equal(toIso(resolved.to));
  });

  it('switches to a custom range when a date input is edited', () => {
    const onChange = Sinon.spy();
    const resolved = resolveDateShortcut('thisYearSoFar');
    const { container } = render(
      <ColumnFilter
        column={column}
        rows={rows}
        value={{ shortcut: 'thisYearSoFar' }}
        onChange={onChange}
      />
    );

    fireEvent.click(container.querySelector('.column-filter-icon'));
    const fromInput = container.querySelectorAll('input[type="date"]')[0];
    fireEvent.change(fromInput, { target: { value: '2000-01-01' } });

    expect(onChange.calledOnceWithExactly('formattedDate', {
      from: '20000101',
      to: String(resolved.to)
    })).to.equal(true);
  });
});
