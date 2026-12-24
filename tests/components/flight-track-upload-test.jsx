/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import FightTrackUpload from '../../src/components/flight-views/flight-track-upload';
import dataService from '../../src/services/data-service';
import igcService from '../../src/services/igc-service';
import MapFacade from '../../src/utils/map-facade';


describe('FightTrackUpload component', () => {
  const OriginalFileReader = global.FileReader;
  const originalPilot = dataService.store.pilot;
  const originalSites = dataService.store.sites;

  beforeEach(() => {
    dataService.store.pilot = { altitudeUnit: 'meters', distanceUnit: 'kilometers' };
    dataService.store.sites = {};
    Sinon.stub(window, 'focus');
  });

  afterEach(() => {
    cleanup();
    global.FileReader = OriginalFileReader;
    dataService.store.pilot = originalPilot;
    dataService.store.sites = originalSites;
    Sinon.restore();
  });

  const selectFile = (container, file, content) => {
    global.FileReader = class {
      readAsText() {
        this.onload({ target: { result: content } });
      }
    };
    const input = container.querySelector('input[type=file]');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [ file ]
    });
    fireEvent.change(input);
  };

  it('does not propagate or clear an existing track when IGC parsing fails', async () => {
    Sinon.stub(igcService, 'parseIgc').rejects(new Error('Invalid IGC'));
    const onLoad = Sinon.spy();
    const { container } = render(<FightTrackUpload onLoad={onLoad}/>);

    selectFile(container, { name: 'bad.igc', size: 10 }, 'bad igc');

    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onLoad.called).to.be.false;
    expect(container.textContent).to.contain('Couldn\'t parse your IGC file.');
  });

  it('keeps a newly selected file when the igc prop changes', async () => {
    Sinon.stub(MapFacade, 'createPromise').returns(new Promise(() => {}));
    const parsed = {
      date: '2026-05-01',
      time: '10:00',
      tz: 'Europe/Berlin',
      flightPoints: [],
      maxAltitude: 1200,
      minAltitude: 1000,
      airtime: 30,
      siteId: null
    };
    const parseStub = Sinon.stub(igcService, 'parseIgc').resolves(parsed);
    const onLoad = Sinon.spy();
    const { container, rerender } = render(
      <FightTrackUpload igc={null} onLoad={onLoad}/>
    );

    selectFile(container, { name: 'new-flight.igc', size: 10 }, 'new igc');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onLoad.calledOnce).to.be.true;
    expect(window.focus.calledOnce).to.be.true;
    expect(container.querySelector('.file-name').textContent).to.equal('new-flight.igc');

    rerender(
      <FightTrackUpload igc='previously loaded igc' onLoad={onLoad}/>
    );
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(container.querySelector('.file-name').textContent).to.equal('new-flight.igc');
    expect(parseStub.callCount).to.equal(1);
  });
});
