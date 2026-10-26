/* eslint-disable */
import { expect } from 'chai';
import igcService from '../../src/services/igc-service';

describe('igcService.getFlightMetrics', () => {
  const metersPerDegree = 6371000 * Math.PI / 180;

  it('computes ground distance, average ground speed and altitude gain', () => {
    const horizontal = metersPerDegree * 0.001;
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 200, airtimeInSeconds: 60 },
      { lat: 0.002, lng: 0, altitude: 250, airtimeInSeconds: 120 }
    ];

    const { groundDistance, averageGroundSpeed, altitudeGain } = igcService.getFlightMetrics(
      flightPoints,
      { launchType: 'foot' }
    );

    expect(groundDistance).to.be.closeTo(2 * horizontal, 0.001);
    expect(averageGroundSpeed).to.be.closeTo((2 * horizontal) / 120, 0.001);
    expect(altitudeGain).to.equal(150);
  });

  it('returns zero metrics for a single point', () => {
    const { groundDistance, averageGroundSpeed, altitudeGain } = igcService.getFlightMetrics([
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 }
    ]);

    expect(groundDistance).to.equal(0);
    expect(averageGroundSpeed).to.equal(null);
    expect(altitudeGain).to.equal(0);
  });

  it('returns no speed when airtime is zero', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 0, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 0, airtimeInSeconds: 0 }
    ];

    const { groundDistance, averageGroundSpeed } = igcService.getFlightMetrics(flightPoints);

    expect(groundDistance).to.be.greaterThan(0);
    expect(averageGroundSpeed).to.equal(null);
  });

  it('ignores small altitude variations', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0, lng: 0, altitude: 101, airtimeInSeconds: 1 },
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 2 },
      { lat: 0, lng: 0, altitude: 101, airtimeInSeconds: 3 },
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 4 }
    ];

    expect(igcService.getAltitudeGain(flightPoints)).to.equal(0);
  });

  describe('winch tow climb exclusion', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 120, airtimeInSeconds: 10 },
      { lat: 0.002, lng: 0, altitude: 200, airtimeInSeconds: 20 },
      { lat: 0.003, lng: 0, altitude: 300, airtimeInSeconds: 30 },
      { lat: 0.004, lng: 0, altitude: 350, airtimeInSeconds: 40 },
      { lat: 0.005, lng: 0, altitude: 340, airtimeInSeconds: 50 },
      { lat: 0.006, lng: 0, altitude: 330, airtimeInSeconds: 60 },
      { lat: 0.007, lng: 0, altitude: 330, airtimeInSeconds: 70 },
      { lat: 0.008, lng: 0, altitude: 350, airtimeInSeconds: 80 },
      { lat: 0.009, lng: 0, altitude: 380, airtimeInSeconds: 90 },
      { lat: 0.010, lng: 0, altitude: 370, airtimeInSeconds: 100 }
    ];

    it('excludes the initial tow climb for winch launches by default', () => {
      const { altitudeGain } = igcService.getFlightMetrics(flightPoints, { launchType: 'winch' });

      expect(altitudeGain).to.equal(50);
    });

    it('includes the initial tow climb when the pilot disabled exclusion', () => {
      const { altitudeGain } = igcService.getFlightMetrics(flightPoints, {
        launchType: 'winch',
        excludeTowClimb: false
      });

      expect(altitudeGain).to.equal(300);
    });

    it('includes the initial climb for foot launches', () => {
      const { altitudeGain } = igcService.getFlightMetrics(flightPoints, { launchType: 'foot' });

      expect(altitudeGain).to.equal(300);
    });

    it('detects a tow release after a plateau', () => {
      const plateauFlightPoints = [
        { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
        { lat: 0.001, lng: 0, altitude: 200, airtimeInSeconds: 30 },
        { lat: 0.002, lng: 0, altitude: 300, airtimeInSeconds: 60 },
        { lat: 0.003, lng: 0, altitude: 300, airtimeInSeconds: 70 },
        { lat: 0.004, lng: 0, altitude: 300, airtimeInSeconds: 85 },
        { lat: 0.005, lng: 0, altitude: 350, airtimeInSeconds: 100 }
      ];

      const { altitudeGain } = igcService.getFlightMetrics(plateauFlightPoints, { launchType: 'winch' });

      expect(altitudeGain).to.equal(50);
    });
  });
});
