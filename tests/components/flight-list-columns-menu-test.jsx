/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Chai from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
import FlightListColumnsMenu from '../../src/components/flight-views/flight-list-columns-menu';

Chai.use(sinonChai);


describe('FlightListColumnsMenu component', () => {
  const columns = [
    { key: 'formattedDate', label: 'Date' },
    { key: 'formattedCircleCount', label: 'Circles' },
    { key: 'formattedThermalEventCount', label: 'Thermals' }
  ];

  let onChange;
  let onReorder;

  const openMenu = container => {
    fireEvent.click(container.querySelector('.flight-list-columns-button'));
  };

  const checkboxes = container => container.querySelectorAll('.flight-list-columns-option input');

  beforeEach(() => {
    onChange = Sinon.spy();
    onReorder = Sinon.spy();
  });

  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('lists all columns and hides a column when unchecked', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={[]}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    expect(checkboxes(container)).to.have.lengthOf(3);
    expect(checkboxes(container)[0].checked).to.be.true;

    fireEvent.click(checkboxes(container)[1]);

    expect(onChange).to.have.been.calledWith([ 'formattedCircleCount' ]);
  });

  it('shows a hidden column again when checked', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={[ 'formattedCircleCount' ]}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    expect(checkboxes(container)[1].checked).to.be.false;

    fireEvent.click(checkboxes(container)[1]);

    expect(onChange).to.have.been.calledWith([]);
  });

  it('keeps the last visible column from being hidden', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={['formattedCircleCount', 'formattedThermalEventCount']}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    expect(checkboxes(container)[0].disabled).to.be.true;

    fireEvent.click(checkboxes(container)[0]);

    expect(onChange).to.not.have.been.called;
  });

  it('marks a hidden column that still has an active filter', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={['formattedCircleCount', 'formattedThermalEventCount']}
        columnFilters={{ formattedCircleCount: [ 'some' ], formattedThermalEventCount: 'All' }}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    const options = container.querySelectorAll('.flight-list-columns-option');
    expect(options[1].querySelector('.flight-list-columns-filter-dot')).to.be.ok;
    expect(options[2].querySelector('.flight-list-columns-filter-dot')).to.not.be.ok;
  });

  it('does not mark visible columns with an active filter', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={[ 'formattedThermalEventCount' ]}
        columnFilters={{ formattedCircleCount: [ 'some' ] }}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    const options = container.querySelectorAll('.flight-list-columns-option');
    expect(options[1].querySelector('.flight-list-columns-filter-dot')).to.not.be.ok;
  });

  it('reorders columns when dragged onto another option', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={[]}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    const options = container.querySelectorAll('.flight-list-columns-option');
    fireEvent.dragStart(options[0].querySelector('.flight-list-columns-handle'));
    fireEvent.dragOver(options[2]);
    fireEvent.drop(options[2]);

    expect(onReorder).to.have.been.calledWith([
      'formattedCircleCount',
      'formattedThermalEventCount',
      'formattedDate'
    ]);
  });

  it('moves the last column to the front when dropped there', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={[]}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    const options = container.querySelectorAll('.flight-list-columns-option');
    fireEvent.dragStart(options[2].querySelector('.flight-list-columns-handle'));
    fireEvent.dragOver(options[0]);
    fireEvent.drop(options[0]);

    expect(onReorder).to.have.been.calledWith([
      'formattedThermalEventCount',
      'formattedDate',
      'formattedCircleCount'
    ]);
  });

  it('closes when clicking outside of the menu', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={[]}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);
    expect(container.querySelector('.flight-list-columns-dropdown')).to.be.ok;

    fireEvent.mouseDown(document.body);

    expect(container.querySelector('.flight-list-columns-dropdown')).to.not.be.ok;
  });
});
