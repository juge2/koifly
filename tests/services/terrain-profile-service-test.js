import { expect } from 'chai';
import terrainProfileService from '../../src/services/terrain-profile-service';


const makeLinePoints = (count, latStep = 0.001) => Array.from({ length: count }, (unused, index) => ({
  airtimeInSeconds: index,
  altitude: 1000 + index,
  lat: 48 + index * latStep,
  lng: 11
}));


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

  describe('sampleTrackByDistance', () => {
    it('samples a straight track by ground distance', () => {
      // 0.001 degrees latitude is about 111 meter per point.
      const points = makeLinePoints(100);
      const plan = terrainProfileService.sampleTrackByDistance(points, 500, 1000);

      expect(plan.trackLengthMeters).to.be.above(10000);
      expect(plan.samples[0]).to.equal(points[0]);
      expect(plan.samples[plan.samples.length - 1]).to.equal(points[points.length - 1]);
      // 11 km with 500 m spacing -> about 23 samples
      expect(plan.samples.length).to.be.within(20, 25);
      expect(plan.spacingMeters).to.be.within(400, 650);
    });

    it('does not waste samples while circling in one place', () => {
      const circling = Array.from({ length: 200 }, (unused, index) => {
        const angle = index * 0.1;
        return {
          airtimeInSeconds: index,
          altitude: 1000,
          lat: 48 + 0.0002 * Math.sin(angle),
          lng: 11 + 0.0002 * Math.cos(angle)
        };
      });
      const plan = terrainProfileService.sampleTrackByDistance(circling, 100, 2000);

      expect(plan.samples.length).to.be.below(10);
      expect(plan.samples[0]).to.equal(circling[0]);
      expect(plan.samples[plan.samples.length - 1]).to.equal(circling[circling.length - 1]);
    });

    it('keeps full coverage when the sample cap is reached', () => {
      const points = makeLinePoints(1000);
      const plan = terrainProfileService.sampleTrackByDistance(points, 10, 50);

      expect(plan.samples.length).to.be.at.most(51);
      expect(plan.samples[plan.samples.length - 1]).to.equal(points[points.length - 1]);
      expect(plan.spacingMeters).to.be.above(10);
    });

    it('handles an empty track', () => {
      expect(terrainProfileService.sampleTrackByDistance(null))
        .to.deep.equal({ samples: [], spacingMeters: 0, trackLengthMeters: 0 });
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
      expect(profile.minAgl).to.equal(100);
      expect(profile.maxAglRaw).to.equal(250);
      expect(profile.version).to.equal(2);
    });

    it('stores refinement metadata', () => {
      const profile = terrainProfileService.buildProfile(
        samples,
        [900, 950, 1000],
        'opentopodata',
        { spacingMeters: 50, targetSpacingMeters: 50, complete: true }
      );

      expect(profile.spacingMeters).to.equal(50);
      expect(profile.targetSpacingMeters).to.equal(50);
      expect(profile.complete).to.equal(true);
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

  describe('mergeProfile', () => {
    const buildBaseProfile = () => terrainProfileService.buildProfile([
      { airtimeInSeconds: 0, altitude: 1000 },
      { airtimeInSeconds: 60, altitude: 1100 }
    ], [1030, 1040], 'opentopodata', {
      spacingMeters: 250,
      targetSpacingMeters: 50,
      candidateCount: 4
    });

    it('adds new samples to the stored profile', () => {
      const merged = terrainProfileService.mergeProfile(
        buildBaseProfile(),
        [ { airtimeInSeconds: 30, altitude: 1050 } ],
        [ 1020 ]
      );

      expect(merged.samples).to.deep.equal([
        { t: 0, e: 1000 },
        { t: 30, e: 990 },
        { t: 60, e: 1010 }
      ]);
      expect(merged.spacingMeters).to.equal(250);
      expect(merged.targetSpacingMeters).to.equal(50);
      expect(merged.candidateCount).to.equal(4);
      expect(merged.complete).to.equal(false);
    });

    it('moves the calibration when a sample reaches lower terrain', () => {
      const merged = terrainProfileService.mergeProfile(
        buildBaseProfile(),
        [ { airtimeInSeconds: 90, altitude: 900 } ],
        [ 950 ]
      );

      expect(merged.offset).to.equal(50);
      expect(merged.minAgl).to.equal(-50);
      expect(merged.maxAglRaw).to.equal(60);
      expect(merged.maxAgl).to.equal(110);
      expect(merged.samples).to.deep.equal([
        { t: 0, e: 980 },
        { t: 60, e: 990 },
        { t: 90, e: 900 }
      ]);
    });

    it('ignores chunks without usable elevations', () => {
      const merged = terrainProfileService.mergeProfile(
        buildBaseProfile(),
        [ { airtimeInSeconds: 30, altitude: 1050 } ],
        [ null ]
      );

      expect(merged).to.equal(null);
    });

    it('does not duplicate samples with the same airtime', () => {
      const merged = terrainProfileService.mergeProfile(
        buildBaseProfile(),
        [ { airtimeInSeconds: 60, altitude: 1100 } ],
        [ 1040 ]
      );

      expect(merged).to.equal(null);
    });

    it('keeps the complete flag from the options', () => {
      const merged = terrainProfileService.mergeProfile(
        buildBaseProfile(),
        [ { airtimeInSeconds: 30, altitude: 1050 } ],
        [ 1020 ],
        { complete: true }
      );

      expect(merged.complete).to.equal(true);
    });

    it('returns null without a profile or samples', () => {
      expect(terrainProfileService.mergeProfile(null, [], [])).to.equal(null);
      expect(terrainProfileService.mergeProfile(buildBaseProfile(), [], [])).to.equal(null);
    });
  });

  describe('needsRefinement', () => {
    it('refines missing and legacy profiles', () => {
      expect(terrainProfileService.needsRefinement(null, { targetSpacingMeters: 50 })).to.equal(true);
      expect(terrainProfileService.needsRefinement({
        samples: [{ t: 0, e: 100 }, { t: 60, e: 200 }]
      }, { targetSpacingMeters: 50 })).to.equal(true);
    });

    it('does not refine a complete profile at the target spacing', () => {
      expect(terrainProfileService.needsRefinement({
        complete: true,
        targetSpacingMeters: 50,
        samples: [{ t: 0, e: 100 }, { t: 60, e: 200 }]
      }, { targetSpacingMeters: 50 })).to.equal(false);
    });

    it('refines when the configured spacing became tighter', () => {
      expect(terrainProfileService.needsRefinement({
        complete: true,
        targetSpacingMeters: 50,
        samples: [{ t: 0, e: 100 }, { t: 60, e: 200 }]
      }, { targetSpacingMeters: 25 })).to.equal(true);
    });

    it('keeps a complete profile when the configured spacing is looser', () => {
      expect(terrainProfileService.needsRefinement({
        complete: true,
        targetSpacingMeters: 50,
        samples: [{ t: 0, e: 100 }, { t: 60, e: 200 }]
      }, { targetSpacingMeters: 100 })).to.equal(false);
    });
  });

  describe('getRefinementProgress', () => {
    it('reports a finished profile as 100 percent', () => {
      expect(terrainProfileService.getRefinementProgress({
        complete: true,
        candidateCount: 100,
        samples: [{ t: 0, e: 100 }, { t: 60, e: 200 }]
      })).to.equal(100);
    });

    it('reports the fraction of stored samples', () => {
      expect(terrainProfileService.getRefinementProgress({
        complete: false,
        candidateCount: 100,
        samples: Array.from({ length: 25 }, (unused, index) => ({ t: index, e: 0 }))
      })).to.equal(25);
    });

    it('returns null without a refinement plan', () => {
      expect(terrainProfileService.getRefinementProgress(null)).to.equal(null);
      expect(terrainProfileService.getRefinementProgress({
        complete: false,
        samples: [{ t: 0, e: 100 }, { t: 60, e: 200 }]
      })).to.equal(null);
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
