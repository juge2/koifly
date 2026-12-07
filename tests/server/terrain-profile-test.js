import { expect } from 'chai';
import { loadElevationsInChunks } from '../../src/server/helpers/terrain-profile';
import terrainProfileService from '../../src/services/terrain-profile-service';


const makeCandidates = count => Array.from({ length: count }, (unused, index) => ({
  airtimeInSeconds: index * 10,
  altitude: 1000,
  lat: 48,
  lng: 11
}));


describe('loadElevationsInChunks', () => {
  const baseProfile = terrainProfileService.buildProfile(
    [{ airtimeInSeconds: 0, altitude: 1000 }, { airtimeInSeconds: 5, altitude: 1010 }],
    [900, 900],
    'opentopodata',
    { spacingMeters: 500, targetSpacingMeters: 50, candidateCount: 250 }
  );

  it('loads elevations in chunks and saves a checkpoint after each chunk', async () => {
    const candidates = makeCandidates(250);
    const chunks = [];
    const checkpoints = [];

    const profile = await loadElevationsInChunks(
      baseProfile,
      candidates,
      chunk => {
        chunks.push(chunk.length);
        return Promise.resolve(chunk.map(() => 950));
      },
      checkpoint => {
        checkpoints.push(checkpoint.samples.length);
        return Promise.resolve();
      }
    );

    expect(chunks).to.deep.equal([100, 100, 50]);
    expect(checkpoints).to.deep.equal([101, 201, 251]);
    expect(profile.samples).to.have.length(251);
    expect(profile.candidateCount).to.equal(250);
    expect(profile.targetSpacingMeters).to.equal(50);
  });

  it('keeps the profile when a chunk has no usable elevations', async () => {
    let checkpointCalls = 0;

    const profile = await loadElevationsInChunks(
      baseProfile,
      makeCandidates(10),
      chunk => Promise.resolve(chunk.map(() => null)),
      () => {
        checkpointCalls++;
        return Promise.resolve();
      }
    );

    expect(profile.samples).to.have.length(2);
    expect(checkpointCalls).to.equal(0);
  });
});
