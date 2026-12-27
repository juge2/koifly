import { expect } from 'chai';
import {
  CURRENT_PILOT_MARKER,
  clonePresetValue,
  getDefaultPresetName,
  getNextPresetId,
  normalizeViewPresets,
  resolvePresetFilters
} from '../../src/utils/view-presets';


describe('shared view presets', () => {
  it('seeds the default only when no stored array exists', () => {
    let seeded = 0;
    const options = {
      createDefault: () => {
        seeded += 1;
        return { id: 'default', name: 'Default' };
      },
      normalize: preset => ({ id: preset.id, name: preset.name })
    };

    expect(normalizeViewPresets(undefined, options)).to.deep.equal([
      { id: 'default', name: 'Default' }
    ]);
    expect(seeded).to.equal(1);

    expect(normalizeViewPresets([], options)).to.deep.equal([]);
    expect(seeded).to.equal(1);

    expect(normalizeViewPresets([
      { id: 'one', name: 'One' },
      { name: 'Missing id' },
      null
    ], options)).to.deep.equal([ { id: 'one', name: 'One' } ]);
  });

  it('deep-clones JSON-serializable preset values', () => {
    const source = { filters: { site: [ 'Alpha' ] } };
    const clone = clonePresetValue(source);
    clone.filters.site.push('Beta');

    expect(source.filters.site).to.deep.equal([ 'Alpha' ]);
    expect(clonePresetValue(null)).to.equal(null);
    expect(clonePresetValue(undefined)).to.equal(undefined);
  });

  it('resolves the current pilot marker in scalar and array filters', () => {
    expect(resolvePresetFilters({
      pilotName: [ CURRENT_PILOT_MARKER ],
      buddy: CURRENT_PILOT_MARKER,
      siteName: [ 'Alpha' ]
    }, 'Pilot One')).to.deep.equal({
      pilotName: [ 'Pilot One' ],
      buddy: 'Pilot One',
      siteName: [ 'Alpha' ]
    });

    expect(resolvePresetFilters({
      pilotName: [ CURRENT_PILOT_MARKER ],
      buddy: CURRENT_PILOT_MARKER
    }, null)).to.deep.equal({});
  });

  it('generates unused ids for a prefix and default names', () => {
    const presets = [
      { id: 'stats-view-preset-1', name: 'View 1' },
      { id: 'stats-view-preset-2', name: 'View 2' }
    ];

    expect(getNextPresetId(presets, 'stats-view-preset')).to.equal('stats-view-preset-3');
    expect(getNextPresetId([], 'stats-view-preset')).to.equal('stats-view-preset-1');
    expect(getDefaultPresetName(presets)).to.equal('View 3');
  });
});
