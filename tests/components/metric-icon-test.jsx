/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import MetricIcon from '../../src/components/flight-views/metric-icon';


describe('MetricIcon component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('uses the colored tone by default', () => {
    Sinon.stub(dataService, 'store').value({ pilot: {} });
    const { container } = render(<MetricIcon name='thermalCircle' tone='thermal'/>);

    expect(container.querySelector('.flight-metric-icon').className).to.contain('x-thermal');
  });

  it('uses the monochrome tone when the pilot setting is monochrome', () => {
    Sinon.stub(dataService, 'store').value({ pilot: { metricIconStyle: 'monochrome' } });
    const { container } = render(<MetricIcon name='maxSpiralSink' tone='sink'/>);

    expect(container.querySelector('.flight-metric-icon').className).to.contain('x-mono');
  });

  it('falls back to the colored tone when there is no pilot in the store', () => {
    Sinon.stub(dataService, 'store').value({ pilot: null });
    const { container } = render(<MetricIcon name='airtime'/>);

    expect(container.querySelector('.flight-metric-icon').className).to.contain('x-general');
  });
});
