import { expect } from 'chai';
import terrainProfileService from '../../src/services/terrain-profile-service';


describe('terrainProfileService', () => {
  describe('getSamples', () => {
    const makePoints = count => Array.from({ length: count }, (unused, index) => ({
      airtimeInSeconds: index,
      altitude: 1000 + index
    }));

    it('returns the original points when there are few of them', () => {
      const points = makePoints(5);
      expect(terrainProfileService.getSamples(points, 10)).to.deep.equal(points);
    });

    it('limits the number of samples and keeps the first and last point', () => {
      const points = makePoints(1000);
      const samples = terrainProfileService.getSamples(points, 10);

      expect(samples).to.have.length(10);
      expect(samples[0]).to.equal(points[0]);
      expect(samples[samples.length - 1]).to.equal(points[points.length - 1]);
    });

    it('handles an empty track', () => {
      expect(terrainProfileService.getSamples(null, 10)).to.deep.equal([]);
      expect(terrainProfileService.getSamples([], 10)).to.deep.equal([]);
    });
  });

  describe('buildProfile', () => {
    const samples = [
      { airtimeInSeconds: 0, altitude: 1000 },
      { airtimeInSeconds: 60, altitude: 1200 },
      { airtimeInSeconds: 120, altitude: 1100 }
    ];

    it('stores elevations and the maximum height above ground', () => {
      const profile = terrainProfileService.buildProfile(samples, [900, 950.04, 1000], 'opentopodata');

      expect(profile.provider).to.equal('opentopodata');
      expect(profile.samples).to.deep.equal([
        { t: 0, e: 900 },
        { t: 60, e: 950 },
        { t: 120, e: 1000 }
      ]);
      expect(profile.maxAgl).to.equal(250);
      expect(profile.maxAglTime).to.equal(60);
    });

    it('skips samples without an elevation', () => {
      const profile = terrainProfileService.buildProfile(samples, [900, null, 1000], 'google');

      expect(profile.samples).to.deep.equal([
        { t: 0, e: 900 },
        { t: 120, e: 1000 }
      ]);
      expect(profile.maxAgl).to.equal(100);
      expect(profile.maxAglTime).to.equal(0);
    });

    it('calibrates the terrain when the flight is below the terrain model', () => {
      const profile = terrainProfileService.buildProfile([
        { airtimeInSeconds: 0, altitude: 1000 },
        { airtimeInSeconds: 60, altitude: 1100 }
      ], [1030, 1040]);

      expect(profile.offset).to.equal(30);
      expect(profile.samples).to.deep.equal([
        { t: 0, e: 1000 },
        { t: 60, e: 1010 }
      ]);
      expect(profile.maxAgl).to.equal(90);
    });

    it('ignores implausibly large terrain offsets', () => {
      const profile = terrainProfileService.buildProfile([
        { airtimeInSeconds: 0, altitude: 1000 },
        { airtimeInSeconds: 60, altitude: 1100 }
      ], [2000, 2000]);

      expect(profile.offset).to.equal(0);
      expect(profile.maxAgl).to.equal(-900);
    });

    it('returns null when fewer than two elevations are known', () => {
      expect(terrainProfileService.buildProfile(samples, [900, null, null])).to.equal(null);
      expect(terrainProfileService.buildProfile([], [])).to.equal(null);
    });
  });

  describe('getElevationAt', () => {
    const profile = {
      samples: [
        { t: 10, e: 1000 },
        { t: 20, e: 1100 },
        { t: 30, e: 1200 }
      ]
    };

    it('interpolates between samples', () => {
      expect(terrainProfileService.getElevationAt(profile, 15)).to.equal(1050);
      expect(terrainProfileService.getElevationAt(profile, 10)).to.equal(1000);
      expect(terrainProfileService.getElevationAt(profile, 20)).to.equal(1100);
      expect(terrainProfileService.getElevationAt(profile, 27.5)).to.equal(1175);
    });

    it('clamps to the first and last sample', () => {
      expect(terrainProfileService.getElevationAt(profile, 0)).to.equal(1000);
      expect(terrainProfileService.getElevationAt(profile, 100)).to.equal(1200);
    });

    it('accepts a plain samples array', () => {
      expect(terrainProfileService.getElevationAt(profile.samples, 15)).to.equal(1050);
    });

    it('accepts a stored JSON string', () => {
      expect(terrainProfileService.getElevationAt(JSON.stringify(profile), 15)).to.equal(1050);
      expect(terrainProfileService.hasProfile(JSON.stringify(profile))).to.equal(true);
    });

    it('returns null when the profile is unavailable', () => {
      expect(terrainProfileService.getElevationAt(null, 10)).to.equal(null);
      expect(terrainProfileService.getElevationAt({ samples: [] }, 10)).to.equal(null);
      expect(terrainProfileService.getElevationAt(profile, NaN)).to.equal(null);
    });
  });

  describe('getAglAt', () => {
    const profile = { samples: [{ t: 0, e: 1000 }, { t: 60, e: 1100 }] };

    it('subtracts terrain elevation from the flight altitude', () => {
      expect(terrainProfileService.getAglAt(profile, 1300, 30)).to.equal(250);
    });

    it('returns null without a terrain profile', () => {
      expect(terrainProfileService.getAglAt(null, 1300, 30)).to.equal(null);
    });
  });
});
