import { expect } from 'chai';
import { formatNominatimAddress } from '../../src/utils/leaflet-map-facade';


describe('formatNominatimAddress', () => {
  it('formats region, state and country', () => {
    expect(formatNominatimAddress({
      county: 'Upper Bavaria',
      state: 'Bavaria',
      country: 'Germany'
    })).to.equal('Upper Bavaria, Bavaria, Germany');
  });

  it('falls back to the city when there is no county', () => {
    expect(formatNominatimAddress({
      city: 'Munich',
      state: 'Bavaria',
      country: 'Germany'
    })).to.equal('Munich, Bavaria, Germany');
  });

  it('does not repeat the same value', () => {
    expect(formatNominatimAddress({
      city: 'Vancouver',
      state: 'Vancouver',
      country: 'Canada'
    })).to.equal('Vancouver, Canada');
  });

  it('returns the unknown address marker when nothing is available', () => {
    expect(formatNominatimAddress({})).to.equal('unknown address');
  });
});
