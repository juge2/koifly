import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import Altitude from '../../src/utils/altitude';


describe('Altitude.formatAltitudeAboveLaunch', () => {
  let originalPilot;

  beforeEach(() => {
    originalPilot = dataService.store.pilot;
    dataService.store.pilot = { altitudeUnit: 'meters' };
  });

  afterEach(() => {
    dataService.store.pilot = originalPilot;
  });

  it('formats zero and positive above-launch values', () => {
    expect(Altitude.formatAltitudeAboveLaunch(0)).to.equal('0 m');
    expect(Altitude.formatAltitudeAboveLaunch(431)).to.equal('431 m');
  });

  it('formats missing or invalid above-launch values as empty', () => {
    expect(Altitude.formatAltitudeAboveLaunch(null)).to.equal('—');
    expect(Altitude.formatAltitudeAboveLaunch(undefined)).to.equal('—');
    expect(Altitude.formatAltitudeAboveLaunch(NaN)).to.equal('—');
  });
});
