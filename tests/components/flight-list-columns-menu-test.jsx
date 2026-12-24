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

  const filterableColumns = [
    { key: 'siteName', label: 'Site', filter: { type: 'select' } },
    { key: 'formattedAirtime', label: 'Airtime', sortingKey: 'airtime', filter: { type: 'range' } }
  ];

  const filterableRows = [
    { id: 1, siteName: 'Alpha', airtime: 100 },
    { id: 2, siteName: 'Beta', airtime: 200 }
  ];

  let onChange;
  let onReorder;
  let onFilterChange;

  const openMenu = container => {
    fireEvent.click(container.querySelector('.flight-list-columns-button'));
  };

  const checkboxes = container => container.querySelectorAll('.flight-list-columns-option input');

  beforeEach(() => {
    onChange = Sinon.spy();
    onReorder = Sinon.spy();
    onFilterChange = Sinon.spy();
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

    const options = container.querySelectorAll('.flight-list-columns-option');
    const circleOption = Array.from(options)
      .find(option => option.querySelector('.flight-list-columns-label').textContent.trim() === 'Circles');
    const circleCheckbox = circleOption.querySelector('input');

    expect(circleCheckbox.checked).to.be.false;

    fireEvent.click(circleCheckbox);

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

  it('shows a filter icon for every filterable column and marks active filters', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={filterableColumns}
        rows={filterableRows}
        hiddenColumns={[]}
        columnFilters={{ siteName: [ 'Alpha' ] }}
        onChange={onChange}
        onReorder={onReorder}
        onFilterChange={onFilterChange}
      />
    );

    openMenu(container);

    const icons = container.querySelectorAll('.column-filter-icon');
    expect(icons).to.have.lengthOf(2);
    expect(icons[0].classList.contains('active')).to.be.true;
    expect(icons[1].classList.contains('active')).to.be.false;
  });

  it('opens the filter editor from the columns menu without hiding the column', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={filterableColumns}
        rows={filterableRows}
        hiddenColumns={[]}
        columnFilters={{}}
        onChange={onChange}
        onReorder={onReorder}
        onFilterChange={onFilterChange}
      />
    );

    openMenu(container);
    fireEvent.click(container.querySelector('.column-filter-icon'));

    expect(container.querySelector('.column-filter-dropdown')).to.be.ok;
    expect(onChange).to.not.have.been.called;

    const beta = Array.from(container.querySelectorAll('.filter-option'))
      .find(option => option.textContent.trim() === 'Beta');
    fireEvent.click(beta);

    expect(onFilterChange).to.have.been.calledWith('siteName', [ 'Beta' ]);
    expect(onChange).to.not.have.been.called;
  });

  it('searches the column list and keeps its filter icons', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={columns}
        hiddenColumns={[]}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    openMenu(container);

    const search = container.querySelector('.flight-list-columns-search input');
    expect(search).to.be.ok;

    fireEvent.change(search, { target: { value: 'therm' } });

    const labels = Array.from(container.querySelectorAll('.flight-list-columns-label'))
      .map(label => label.textContent.trim());
    expect(labels).to.deep.equal([ 'Thermals' ]);
  });

  it('fuzzy-searches the column list and shows a no-results message', () => {
    const { container } = render(
      <FlightListColumnsMenu
        columns={filterableColumns}
        rows={filterableRows}
        hiddenColumns={[]}
        onChange={onChange}
        onReorder={onReorder}
        onFilterChange={onFilterChange}
      />
    );

    openMenu(container);

    const search = container.querySelector('.flight-list-columns-search input');

    // Subsequence match: airtime -> "artm".
    fireEvent.change(search, { target: { value: 'artm' } });
    expect(Array.from(container.querySelectorAll('.flight-list-columns-label'))
      .map(label => label.textContent.trim())).to.deep.equal([ 'Airtime' ]);
    expect(container.querySelectorAll('.column-filter-icon')).to.have.lengthOf(1);

    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(container.querySelector('.flight-list-columns-no-results')).to.be.ok;
    expect(container.querySelectorAll('.flight-list-columns-option')).to.have.lengthOf(0);
  });

  describe('grouped columns', () => {
    const groupedColumns = [
      { key: 'date', label: 'Date', group: 'base' },
      { key: 'altitude', label: 'Altitude', group: 'base' },
      { key: 'glider', label: 'Glider', group: 'glider' },
      { key: 'thermals', label: 'Thermals', group: 'thermals' },
      { key: 'xc', label: 'XC distance', group: 'xc' },
      { key: 'loose', label: 'Loose column' }
    ];
    const groups = [
      { key: 'base', label: 'Base' },
      { key: 'glider', label: 'Glider' },
      { key: 'thermals', label: 'Thermals' },
      { key: 'xc', label: 'XC' }
    ];
    const hiddenColumns = ['altitude', 'glider', 'thermals', 'loose'];

    const labels = container => Array.from(container.querySelectorAll('.flight-list-columns-label'))
      .map(label => label.textContent.trim());
    const headers = container => Array.from(container.querySelectorAll('.flight-list-columns-header'))
      .map(header => header.textContent.trim());

    const renderGrouped = () => render(
      <FlightListColumnsMenu
        columns={groupedColumns}
        groups={groups}
        hiddenColumns={hiddenColumns}
        onChange={onChange}
        onReorder={onReorder}
      />
    );

    it('shows visible columns first, then non-empty groups, then uncategorized columns', () => {
      const { container } = renderGrouped();

      openMenu(container);

      expect(headers(container)).to.deep.equal(['Visible', 'Base', 'Glider', 'Thermals']);
      expect(labels(container)).to.deep.equal([
        'Date',
        'XC distance',
        'Altitude',
        'Glider',
        'Thermals',
        'Loose column'
      ]);

      const options = Array.from(container.querySelectorAll('.flight-list-columns-option'));
      expect(options[0].querySelector('.flight-list-columns-handle')).to.be.ok;
      expect(options[1].querySelector('.flight-list-columns-handle')).to.be.ok;
      expect(options[2].classList.contains('flight-list-columns-option-grouped')).to.be.true;
      expect(options[3].classList.contains('flight-list-columns-option-grouped')).to.be.true;
      expect(options[4].classList.contains('flight-list-columns-option-grouped')).to.be.true;
      expect(options[5].classList.contains('flight-list-columns-option-grouped')).to.be.false;
      expect(options[2].querySelector('.flight-list-columns-handle')).to.not.be.ok;
      expect(options[3].querySelector('.flight-list-columns-handle')).to.not.be.ok;
      expect(options[4].querySelector('.flight-list-columns-handle')).to.not.be.ok;
      expect(options[5].querySelector('.flight-list-columns-handle')).to.not.be.ok;
      expect(container.querySelectorAll('.flight-list-columns-handle')).to.have.lengthOf(2);
    });

    it('keeps the structure while searching and hides empty groups', () => {
      const { container } = renderGrouped();

      openMenu(container);
      const search = container.querySelector('.flight-list-columns-search input');
      fireEvent.change(search, { target: { value: 'therm' } });

      expect(headers(container)).to.deep.equal([ 'Thermals' ]);
      expect(labels(container)).to.deep.equal([ 'Thermals' ]);
    });

    it('only reorders visible columns and leaves hidden columns in place', () => {
      const { container } = render(
        <FlightListColumnsMenu
          columns={groupedColumns}
          groups={groups}
          hiddenColumns={['altitude', 'thermals', 'loose']}
          onChange={onChange}
          onReorder={onReorder}
        />
      );

      openMenu(container);

      const options = container.querySelectorAll('.flight-list-columns-option');
      fireEvent.dragStart(options[0].querySelector('.flight-list-columns-handle'));
      fireEvent.dragOver(options[2]);
      fireEvent.drop(options[2]);

      // Visible: Date, Glider, XC distance -> Glider, XC distance, Date.
      expect(onReorder).to.have.been.calledWith([
        'glider',
        'altitude',
        'xc',
        'thermals',
        'date',
        'loose'
      ]);
    });
  });
});
