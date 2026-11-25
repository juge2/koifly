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
