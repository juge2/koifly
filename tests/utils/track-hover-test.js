import { expect } from 'chai';
import { findNearestTrackIndex } from '../../src/utils/track-hover';


const makePoints = () => [
  { lat: 48.0000, lng: 11.0000 },
  { lat: 48.0010, lng: 11.0000 },
  { lat: 48.0020, lng: 11.0000 }
];


describe('findNearestTrackIndex', () => {
  it('returns the point under the cursor', () => {
    expect(findNearestTrackIndex(makePoints(), 48.0010, 11.0000, 13)).to.equal(1);
  });

  it('snaps only within the pixel margin', () => {
    // At zoom 16 one pixel is about 1.6 meters. A small sideways offset stays
    // inside the margin; a ~37 m offset (~23 px) does not.
    expect(findNearestTrackIndex(makePoints(), 48.0010, 11.00005, 16, 10)).to.equal(1);
    expect(findNearestTrackIndex(makePoints(), 48.0010, 11.0005, 16, 10)).to.equal(null);
  });

  it('matches the line between two points, not only the points', () => {
    // At zoom 17 the two points are hundreds of pixels apart; hovering halfway
    // between them is far from both points but on the drawn line.
    const index = findNearestTrackIndex(makePoints(), 48.0004, 11.0000, 17, 4);
    expect(index).to.equal(0);
  });

  it('handles empty and invalid input', () => {
    expect(findNearestTrackIndex(null, 48, 11, 13)).to.equal(null);
    expect(findNearestTrackIndex([], 48, 11, 13)).to.equal(null);
    expect(findNearestTrackIndex(makePoints(), NaN, 11, 13)).to.equal(null);
    expect(findNearestTrackIndex(makePoints(), 48, NaN, 13)).to.equal(null);
    expect(findNearestTrackIndex(makePoints(), 48, 11, NaN)).to.equal(null);
  });
});
