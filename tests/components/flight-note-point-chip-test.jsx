/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import FlightNotePointChip from '../../src/components/flight-views/flight-note-point-chip';


const rows = [
  { label: 'Local time', value: '12:34:56' },
  { label: 'Speed', value: '38 km/h' },
  { label: 'Ground speed', value: '35 km/h' },
  { label: 'Climb / sink', value: '+1.2 m/s' },
  { label: 'Bearing', value: '90° (E)' },
  { label: 'Position', value: '48.00000, 11.00000' },
  { label: 'GPS altitude', value: '1234 m' },
  { label: 'Height AGL', value: '300 m' },
  { label: 'Terrain', value: '934 m' }
];


describe('FlightNotePointChip component', () => {
  afterEach(cleanup);

  it('shows the key point stats', () => {
    const { container } = render(<FlightNotePointChip rows={rows} pointIndex={3}/>);
    const text = container.textContent;

    expect(text).to.contain('12:34:56');
    expect(text).to.contain('38 km/h');
    expect(text).to.contain('+1.2 m/s');
    expect(text).to.contain('1234 m');
    expect(text).to.contain('AGL 300 m');
  });

  it('falls back to the cached time when stats are unavailable', () => {
    const { container } = render(
      <FlightNotePointChip rows={null} pointIndex={3} fallbackTime='10:00:00'/>
    );

    expect(container.textContent).to.contain('10:00:00');
  });

  it('calls onClick when interactive', () => {
    let clicked = false;
    const { container } = render(
      <FlightNotePointChip
        rows={rows}
        pointIndex={3}
        onClick={() => {
          clicked = true;
        }}
      />
    );

    fireEvent.click(container.querySelector('button'));
    expect(clicked).to.equal(true);
  });
});
