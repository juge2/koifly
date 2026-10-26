/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Chai from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
Chai.use(sinonChai);

import FlightIgcRecordsTable from '../../src/components/flight-views/flight-igc-records-table';


describe('FlightIgcRecordsTable component', () => {
  const rows = [
    {
      altitude: 100,
      gpsAltitude: 120,
      index: 0,
      isGlitch: false,
      lat: 51.1,
      lineIndex: 2,
      lng: 12.1,
      nextAltitudeDiff: 10,
      pressureAltitude: 100,
      previousAltitudeDiff: null,
      raw: 'B1311515159856N01258984EA000890011381',
      timeInSeconds: 3600
    },
    {
      altitude: 110,
      gpsAltitude: null,
      index: 1,
      isGlitch: false,
      lat: 51.2,
      lineIndex: 3,
      lng: 12.2,
      nextAltitudeDiff: null,
      pressureAltitude: 110,
      previousAltitudeDiff: 10,
      raw: 'B1311525159857N01258985EA0009000114',
      timeInSeconds: 3660
    }
  ];

  let element;
  let onRemove;
  let onSelect;
  let onSelectAll;
  let onToggleSelect;

  beforeEach(() => {
    onRemove = Sinon.spy();
    onSelect = Sinon.spy();
    onSelectAll = Sinon.spy();
    onToggleSelect = Sinon.spy();
    element = (
      <FlightIgcRecordsTable
        rows={rows}
        selectedIndex={0}
        selectedIndexes={[ 0 ]}
        hoveredIndex={null}
        filterKey='all'
        onSelect={onSelect}
        onToggleSelect={onToggleSelect}
        onSelectAll={onSelectAll}
        onRemove={onRemove}
      />
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('renders GPS and barometric altitude columns', () => {
    const { container, getByText } = render(element);
    const firstRowCells = container.querySelectorAll('.igc-record-row')[0].querySelectorAll('.igc-record-cell');
    const secondRowCells = container.querySelectorAll('.igc-record-row')[1].querySelectorAll('.igc-record-cell');

    expect(getByText('GPS alt')).to.be.ok;
    expect(getByText('Baro alt')).to.be.ok;
    expect(firstRowCells[4].textContent).to.equal('120');
    expect(firstRowCells[5].textContent).to.equal('100');
    expect(secondRowCells[4].textContent).to.equal('—');
    expect(secondRowCells[5].textContent).to.equal('110');
  });

  it('toggles row selection without selecting the row', () => {
    const { getByLabelText } = render(element);

    fireEvent.click(getByLabelText('Select point 2'));

    expect(onToggleSelect).to.have.been.calledWith(1);
    expect(onSelect).to.not.have.been.called;
  });

  it('extends selection on shift-clicking a checkbox', () => {
    const { getByLabelText } = render(element);

    fireEvent.click(getByLabelText('Select point 2'), { shiftKey: true });

    expect(onSelect).to.have.been.calledWith(1);
    expect(onToggleSelect).to.not.have.been.called;
  });

  it('calls onSelectAll with the new selection state', () => {
    const { getByLabelText } = render(element);

    fireEvent.click(getByLabelText('Select all visible points'));

    expect(onSelectAll).to.have.been.calledWith(true);
  });

  it('marks selected rows and the active row', () => {
    const { container } = render(element);
    const rowElements = container.querySelectorAll('.igc-record-row');

    expect(rowElements[0].className).to.contain('x-multi-selected');
    expect(rowElements[0].className).to.contain('x-selected');
    expect(rowElements[1].className).to.not.contain('x-multi-selected');
  });
});
