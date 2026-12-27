/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Chai from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
import uiStateService from '../../src/services/ui-state-service';
import FlightListFilterSummary, {
  formatFilterValue,
  isFilterActive
} from '../../src/components/flight-views/flight-list-filter-summary';

Chai.use(sinonChai);


describe('FlightListFilterSummary component', () => {
  const columns = [
    {
      key: 'formattedDate',
      label: 'Date',
      sortingKey: 'dateNum',
      filter: { type: 'range', format: 'date' }
    },
    {
      key: 'siteName',
      label: 'Site',
      filter: { type: 'select' }
    },
    {
      key: 'formattedCircleCount',
      label: 'Circles',
      sortingKey: 'circleCount',
      filter: { type: 'range' }
    },
    {
      key: 'formattedXcScoreDhvxc',
      label: 'DHV-XC score',
      sortingKey: 'xcScoreDhvxc',
      filter: { type: 'range' }
    },
    {
      key: 'formattedMediaSize',
      label: 'Media size',
      sortingKey: 'mediaSize',
      filter: { type: 'range' }
    },
    {
      key: 'notesText',
      label: 'Full notes',
      filter: { type: 'text' }
    }
  ];

  const rows = [
    { id: 1, dateNum: 20260101, siteName: 'Alpha', circleCount: 3, xcScoreDhvxc: 10 },
    { id: 2, dateNum: 20260615, siteName: 'Beta', circleCount: 8, xcScoreDhvxc: 20 }
  ];

  let onChange;
  let originalSessionStorage;

  const createSessionStorageMock = () => {
    const values = {};
    return {
      getItem: key => (Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null),
      setItem: (key, value) => {
        values[key] = String(value);
      },
      removeItem: key => {
        delete values[key];
      },
      clear: () => {
        Object.keys(values).forEach(key => {
          delete values[key];
        });
      }
    };
  };

  const renderSummary = (props = {}) => render(
    <FlightListFilterSummary
      columns={columns}
      rows={rows}
      columnFilters={{}}
      onChange={onChange}
      {...props}
    />
  );

  beforeEach(() => {
    uiStateService.reset();
    onChange = Sinon.spy();
    originalSessionStorage = Object.getOwnPropertyDescriptor(window, 'sessionStorage');
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      value: createSessionStorageMock()
    });
  });

  afterEach(() => {
    cleanup();
    uiStateService.reset();
    Sinon.restore();
    if (originalSessionStorage) {
      Object.defineProperty(window, 'sessionStorage', originalSessionStorage);
    }
  });

  it('shows an empty state when no filter is active', () => {
    const { container } = renderSummary();

    expect(container.querySelector('.flight-filter-summary-empty').textContent)
      .to.contain('No filters applied');
    expect(container.querySelectorAll('.flight-filter-chip')).to.have.lengthOf(0);
  });

  it('collapses and expands the chips', () => {
    const { container } = renderSummary({
      columnFilters: { siteName: [ 'Alpha' ] }
    });

    expect(container.querySelectorAll('.flight-filter-chip')).to.have.lengthOf(1);

    fireEvent.click(container.querySelector('.flight-filter-summary-toggle'));

    expect(container.querySelector('.flight-filter-summary').classList.contains('x-collapsed')).to.be.true;
    expect(container.querySelectorAll('.flight-filter-chip')).to.have.lengthOf(0);
    expect(container.querySelector('.flight-filter-summary-count').textContent).to.contain('1 active');

    fireEvent.click(container.querySelector('.flight-filter-summary-toggle'));

    expect(container.querySelector('.flight-filter-summary').classList.contains('x-collapsed')).to.be.false;
    expect(container.querySelectorAll('.flight-filter-chip')).to.have.lengthOf(1);
  });

  it('closes the editor when the summary is collapsed', () => {
    const { container } = renderSummary({
      columnFilters: { siteName: [ 'Alpha' ] }
    });

    fireEvent.click(container.querySelector('.flight-filter-chip-main'));
    expect(container.querySelector('.flight-filter-editor')).to.be.ok;

    fireEvent.click(container.querySelector('.flight-filter-summary-toggle'));
    expect(container.querySelector('.flight-filter-editor')).to.not.be.ok;
  });

  it('remembers the collapsed state for the browser session', () => {
    const first = renderSummary();
    fireEvent.click(first.container.querySelector('.flight-filter-summary-toggle'));
    expect(uiStateService.getSetting('flightListFilterCollapsed')).to.equal(true);
    expect(window.sessionStorage.getItem('koifly-flight-filter-collapsed')).to.equal(null);
    first.unmount();

    const second = renderSummary();
    expect(second.container.querySelector('.flight-filter-summary').classList.contains('x-collapsed')).to.be.true;
  });

  it('lists a chip for every active filter, including hidden columns', () => {
    const { container } = renderSummary({
      columnFilters: {
        siteName: [ 'Alpha' ],
        formattedCircleCount: { from: '2', to: '5' },
        formattedDate: 'All'
      }
    });

    const chips = container.querySelectorAll('.flight-filter-chip');
    expect(chips).to.have.lengthOf(2);
    expect(chips[0].textContent).to.contain('Site');
    expect(chips[0].textContent).to.contain('Alpha');
    expect(chips[1].textContent).to.contain('Circles');
    expect(chips[1].textContent).to.contain('2 – 5');
  });

  it('opens and closes the editor when a chip is clicked', () => {
    const { container } = renderSummary({
      columnFilters: { siteName: [ 'Alpha' ] }
    });

    fireEvent.click(container.querySelector('.flight-filter-chip-main'));
    expect(container.querySelector('.flight-filter-editor')).to.be.ok;
    expect(container.querySelector('.flight-filter-editor-title').textContent).to.contain('Site');

    fireEvent.click(container.querySelector('.flight-filter-editor-done'));
    expect(container.querySelector('.flight-filter-editor')).to.not.be.ok;
  });

  it('edits a filter directly from the summary editor', () => {
    const { container } = renderSummary({
      columnFilters: { siteName: [ 'Alpha' ] }
    });

    fireEvent.click(container.querySelector('.flight-filter-chip-main'));

    const beta = Array.from(container.querySelectorAll('.filter-option'))
      .find(option => option.textContent.trim() === 'Beta');
    fireEvent.click(beta);

    expect(onChange).to.have.been.calledWith('siteName', ['Alpha', 'Beta']);
  });

  it('removes a filter from its chip', () => {
    const { container } = renderSummary({
      columnFilters: { siteName: [ 'Alpha' ] }
    });

    fireEvent.click(container.querySelector('.flight-filter-chip-remove'));

    expect(onChange).to.have.been.calledWith('siteName', 'All');
  });

  it('clears every active filter at once', () => {
    const { container } = renderSummary({
      columnFilters: {
        siteName: [ 'Alpha' ],
        formattedCircleCount: { from: '2', to: '5' }
      }
    });

    fireEvent.click(container.querySelector('.flight-filter-summary-clear'));

    expect(onChange).to.have.been.calledWith('siteName', 'All');
    expect(onChange).to.have.been.calledWith('formattedCircleCount', 'All');
  });

  it('formats select, date, media size and text values for display', () => {
    expect(formatFilterValue(columns[1], ['Alpha', 'Beta'])).to.equal('Alpha, Beta');
    expect(formatFilterValue(columns[0], { from: '20260101', to: '20260615' }))
      .to.equal('Jan 1, 2026 – Jun 15, 2026');
    expect(formatFilterValue(columns[0], { shortcut: 'thisYearSoFar' }))
      .to.equal('This year so far');
    expect(formatFilterValue(columns[4], { from: '1024', to: '2048' }))
      .to.equal('1 KB – 2 KB');
    expect(formatFilterValue(columns[5], '  cloud street  ')).to.equal('cloud street');
  });

  it('formats site and glider range values with their units', () => {
    const airtimeColumn = {
      key: 'formattedAirtime',
      label: 'Airtime',
      sortingKey: 'trueAirtime',
      filter: { type: 'range' }
    };
    const sinceInspectionColumn = {
      key: 'formattedAirtimeSinceInspection',
      label: 'Airtime since inspection',
      sortingKey: 'airtimeSinceInspection',
      filter: { type: 'range' }
    };
    const intervalColumn = {
      key: 'formattedInspectionInterval',
      label: 'Inspection interval',
      sortingKey: 'inspectionIntervalMonths',
      filter: { type: 'range' }
    };

    expect(formatFilterValue(airtimeColumn, { from: '90', to: '' }))
      .to.equal('≥ 1 h 30 min');
    expect(formatFilterValue(sinceInspectionColumn, { from: '', to: '45' }))
      .to.equal('≤ 45 min');
    expect(formatFilterValue(intervalColumn, { from: '24', to: '' }))
      .to.equal('≥ 24 months');
  });

  it('stores the collapsed state under the configured uiStateKey', () => {
    renderSummary({ uiStateKey: 'siteListFilterCollapsed' });

    fireEvent.click(document.querySelector('.flight-filter-summary-toggle'));

    expect(uiStateService.getSetting('siteListFilterCollapsed')).to.equal(true);
    expect(uiStateService.getSetting('flightListFilterCollapsed', false)).to.equal(false);
  });

  it('detects active filter values', () => {
    expect(isFilterActive('All')).to.be.false;
    expect(isFilterActive('   ')).to.be.false;
    expect(isFilterActive({ from: '', to: '' })).to.be.false;
    expect(isFilterActive([])).to.be.false;
    expect(isFilterActive([ 'Alpha' ])).to.be.true;
    expect(isFilterActive({ from: '1', to: '' })).to.be.true;
    expect(isFilterActive('cloud')).to.be.true;
  });

  it('shows and edits a text filter chip', () => {
    const { container } = renderSummary({
      columnFilters: { notesText: 'cloud street' }
    });

    const chip = container.querySelector('.flight-filter-chip');
    expect(chip.textContent).to.contain('Full notes');
    expect(chip.textContent).to.contain('cloud street');

    fireEvent.click(chip.querySelector('.flight-filter-chip-main'));

    const input = container.querySelector('.column-filter-inline .filter-text-input');
    expect(input.value).to.equal('cloud street');

    fireEvent.change(input, { target: { value: 'ridge' } });
    expect(onChange).to.have.been.calledWith('notesText', 'ridge');
  });
});
