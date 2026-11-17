/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Chai from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
import dataService from '../../src/services/data-service';
import FlightCircleAnalysis from '../../src/components/flight-views/flight-circle-analysis';

Chai.use(sinonChai);


describe('FlightCircleAnalysis component', () => {
  const analysis = {
    summary: {
      circleCount: 4,
      leftCircleCount: 1,
      rightCircleCount: 3,
      flatCircleCount: 1,
      thermalCircleCount: 2,
      downCircleCount: 1,
      spiralCircleCount: 0,
      thermalEventCount: 2,
      thermalGainAvg: 140.4,
      thermalGainMax: 140,
      averageCircleDiameter: 77,
      minCircleDiameter: 50,
      maxCircleDiameter: 100,
      maxThermalClimb: 1.7,
      maxThermalSink: -0.7,
      maxSpiralClimb: null,
      maxSpiralSink: null
    },
    thermals: [
      {
        startIndex: 10,
        endIndex: 20,
        startTime: 303,
        endTime: 656,
        duration: 353,
        circleCount: 2,
        gain: 140,
        climbRate: 0.4,
        maxClimb: 1.7,
        maxSink: -0.7,
        direction: 'right'
      },
      {
        startIndex: 30,
        endIndex: 40,
        startTime: 700,
        endTime: 800,
        duration: 100,
        circleCount: 1,
        gain: 20,
        climbRate: 0.2,
        maxClimb: 0.8,
        maxSink: null,
        direction: 'left'
      }
    ],
    circles: []
  };

  let element;
  let onSelectThermal;

  beforeEach(() => {
    onSelectThermal = Sinon.spy();
    Sinon.stub(dataService, 'store').value({ pilot: { altitudeUnit: 'meters' } });
    element = (
      <FlightCircleAnalysis
        analysis={analysis}
        selectedThermalIndex={0}
        onSelectThermal={onSelectThermal}
      />
    );
  });

  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('renders percentages, integer thermal gain and combined diameter', () => {
    const { container } = render(element);

    expect(container.textContent).to.contain('2 (50%)');
    expect(container.textContent).to.contain('1 (25%)');
    expect(container.textContent).to.contain('140 meters');
    expect(container.textContent).not.to.contain('140.00');
    expect(container.textContent).to.contain('77 meters (50–100 meters)');
    expect(container.querySelectorAll('.flight-metric-icon')).to.have.lengthOf(21);
  });

  it('renders a sortable thermal event table with selectable rows', () => {
    const { container, getByText } = render(element);
    const getRows = () => container.querySelectorAll('tbody tr');

    expect(getByText('Start')).to.be.ok;
    expect(getByText('Avg climb')).to.be.ok;
    expect(getRows()).to.have.lengthOf(2);
    expect(getRows()[0].className).to.contain('x-selected');
    expect(getRows()[0].textContent).to.contain('#1');

    fireEvent.click(getByText('Gain'));
    fireEvent.click(getByText('Gain'));

    expect(getRows()[0].textContent).to.contain('#2');

    fireEvent.click(getRows()[0]);

    expect(onSelectThermal).to.have.been.calledWith(1);
  });
});
