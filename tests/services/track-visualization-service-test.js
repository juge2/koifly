import { expect } from 'chai';
import TrackVisualizationService from '../../src/services/track-visualization-service';


describe('TrackVisualizationService', () => {
  describe('getSpeedValues', () => {
    it('computes ground speed in km/h between points', () => {
      const points = [
        { lat: 0, lng: 0, airtimeInSeconds: 0 },
        { lat: 0, lng: 0.001, airtimeInSeconds: 10 }
      ];

      const values = TrackVisualizationService.getSpeedValues(points);

      expect(values[0]).to.equal(0);
      // ~111.2 m in 10 s = ~40.03 km/h
      expect(values[1]).to.be.closeTo(40.03, 0.05);
    });

    it('returns 0 when time does not advance', () => {
      const points = [
        { lat: 0, lng: 0, airtimeInSeconds: 5 },
        { lat: 0, lng: 0.001, airtimeInSeconds: 5 }
      ];

      expect(TrackVisualizationService.getSpeedValues(points)).to.deep.equal([0, 0]);
    });
  });

  describe('getLiftValues', () => {
    it('computes climb rate in m/s', () => {
      const points = [
        { altitude: 1000, airtimeInSeconds: 0 },
        { altitude: 1010, airtimeInSeconds: 2 },
        { altitude: 1000, airtimeInSeconds: 4 }
      ];

      const values = TrackVisualizationService.getLiftValues(points);

      expect(values).to.deep.equal([0, 5, -5]);
    });

    it('returns 0 when time does not advance', () => {
      const points = [
        { altitude: 1000, airtimeInSeconds: 5 },
        { altitude: 1100, airtimeInSeconds: 5 }
      ];

      expect(TrackVisualizationService.getLiftValues(points)).to.deep.equal([0, 0]);
    });
  });

  describe('getCardinalDirection', () => {
    it('returns 16-point compass directions', () => {
      expect(TrackVisualizationService.getCardinalDirection(0)).to.equal('N');
      expect(TrackVisualizationService.getCardinalDirection(12)).to.equal('NNE');
      expect(TrackVisualizationService.getCardinalDirection(45)).to.equal('NE');
      expect(TrackVisualizationService.getCardinalDirection(90)).to.equal('E');
      expect(TrackVisualizationService.getCardinalDirection(180)).to.equal('S');
      expect(TrackVisualizationService.getCardinalDirection(270)).to.equal('W');
      expect(TrackVisualizationService.getCardinalDirection(350)).to.equal('N');
    });

    it('handles negative and out-of-range bearings', () => {
      expect(TrackVisualizationService.getCardinalDirection(-90)).to.equal('W');
      expect(TrackVisualizationService.getCardinalDirection(450)).to.equal('E');
    });
  });

  describe('getPointIndex', () => {
    const points = [
      { airtimeInSeconds: 0 },
      { airtimeInSeconds: 10 },
      { airtimeInSeconds: 20 }
    ];

    it('finds the last point at or before the given time', () => {
      expect(TrackVisualizationService.getPointIndex(points, 0)).to.equal(0);
      expect(TrackVisualizationService.getPointIndex(points, 5)).to.equal(0);
      expect(TrackVisualizationService.getPointIndex(points, 10)).to.equal(1);
      expect(TrackVisualizationService.getPointIndex(points, 19)).to.equal(1);
      expect(TrackVisualizationService.getPointIndex(points, 25)).to.equal(2);
    });
  });

  describe('pilot unit conversions', () => {
    it('converts ground speed to the pilot distance unit', () => {
      expect(TrackVisualizationService.getSpeedInPilotUnits(100, 'kilometers')).to.equal(100);
      expect(TrackVisualizationService.getSpeedInPilotUnits(100, 'miles')).to.be.closeTo(62.14, 0.01);
    });

    it('returns the speed unit label', () => {
      expect(TrackVisualizationService.getSpeedUnitLabel('kilometers')).to.equal('km/h');
      expect(TrackVisualizationService.getSpeedUnitLabel('miles')).to.equal('mph');
    });

    it('converts lift to the pilot altitude unit', () => {
      expect(TrackVisualizationService.getLiftInPilotUnits(2, 'meters')).to.equal(2);
      expect(TrackVisualizationService.getLiftInPilotUnits(2, 'feet')).to.equal(394);
    });

    it('returns the lift unit label', () => {
      expect(TrackVisualizationService.getLiftUnitLabel('meters')).to.equal('m/s');
      expect(TrackVisualizationService.getLiftUnitLabel('feet')).to.equal('ft/min');
    });
  });

  describe('getBearingRadians', () => {
    const origin = { lat: 0, lng: 0 };

    it('returns 0 for north', () => {
      expect(TrackVisualizationService.getBearingRadians(origin, { lat: 1, lng: 0 })).to.be.closeTo(0, 0.0001);
    });

    it('returns PI/2 for east', () => {
      expect(TrackVisualizationService.getBearingRadians(origin, { lat: 0, lng: 1 })).to.be.closeTo(Math.PI / 2, 0.0001);
    });

    it('returns PI for south', () => {
      expect(TrackVisualizationService.getBearingRadians(origin, { lat: -1, lng: 0 })).to.be.closeTo(Math.PI, 0.0001);
    });

    it('returns -PI/2 for west', () => {
      expect(TrackVisualizationService.getBearingRadians(origin, { lat: 0, lng: -1 })).to.be.closeTo(-Math.PI / 2, 0.0001);
    });
  });

  describe('getSmoothedValues', () => {
    it('keeps constant values unchanged', () => {
      expect(TrackVisualizationService.getSmoothedValues([2, 2, 2])).to.deep.equal([2, 2, 2]);
    });

    it('smooths a single spike', () => {
      const values = TrackVisualizationService.getSmoothedValues([0, 10, 0], 1);

      expect(values[0]).to.equal(5);
      expect(values[1]).to.be.closeTo(10 / 3, 0.0001);
      expect(values[2]).to.equal(5);
    });
  });

  describe('lift colors', () => {
    it('uses red for sink and green for climb', () => {
      const stops = TrackVisualizationService.getColorStops('lift');

      expect(stops[0].color).to.equal('#9f1239');
      expect(stops[stops.length - 1].color).to.equal('#047857');
      expect(stops.find(stop => stop.value === -2).color).to.equal('#e11d48');
      expect(stops.find(stop => stop.value === 2).color).to.equal('#10b981');
    });
  });

  describe('getColors', () => {
    it('returns a hex color for every point', () => {
      const points = [
        { lat: 0, lng: 0, altitude: 1000, airtimeInSeconds: 0 },
        { lat: 0, lng: 0.001, altitude: 1010, airtimeInSeconds: 2 },
        { lat: 0, lng: 0.002, altitude: 1000, airtimeInSeconds: 4 }
      ];

      const colors = TrackVisualizationService.getColors('lift', points);

      expect(colors).to.have.length(3);
      colors.forEach(color => expect(color).to.match(/^#[0-9a-f]{6}$/));
    });
  });

  describe('getLegend', () => {
    it('shows speed limits in kilometers per hour', () => {
      const legend = TrackVisualizationService.getLegend('speed', { distanceUnit: 'kilometers' });

      expect(legend.title).to.equal('Ground speed');
      expect(legend.minText).to.equal('0 km/h');
      expect(legend.maxText).to.equal('80 km/h');
    });

    it('converts speed limits to miles per hour', () => {
      const legend = TrackVisualizationService.getLegend('speed', { distanceUnit: 'miles' });

      expect(legend.maxText).to.equal('50 mph');
    });

    it('shows lift limits in meters per second', () => {
      const legend = TrackVisualizationService.getLegend('lift', { altitudeUnit: 'meters' });

      expect(legend.title).to.equal('Climb / sink');
      expect(legend.minText).to.equal('-5.0 m/s');
      expect(legend.maxText).to.equal('5.0 m/s');
    });

    it('converts lift limits to feet per minute', () => {
      const legend = TrackVisualizationService.getLegend('lift', { altitudeUnit: 'feet' });

      expect(legend.minText).to.equal('-984 ft/min');
      expect(legend.maxText).to.equal('984 ft/min');
    });
  });
});
