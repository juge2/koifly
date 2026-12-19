/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import {
  MAX_UI_STATE_JSON_LENGTH,
  mergeUiStateMode,
  parseUiState,
  validateUiStateForMode
} from '../../src/utils/ui-state';


describe('ui state helpers', () => {
  it('parses UI state objects and JSON strings with only desktop/mobile modes', () => {
    expect(parseUiState(null)).to.equal(null);
    expect(parseUiState('{bad json')).to.equal(null);
    expect(parseUiState('[]')).to.equal(null);
    expect(parseUiState({
      version: 3,
      desktop: { flightListFilters: { siteName: [ 'Alpha' ] } },
      mobile: { flightListHiddenColumns: [ 'pilotName' ] },
      other: { ignored: true }
    })).to.deep.equal({
      version: 1,
      desktop: { flightListFilters: { siteName: [ 'Alpha' ] } },
      mobile: { flightListHiddenColumns: [ 'pilotName' ] }
    });

    expect(parseUiState(JSON.stringify({ mobile: { mapProvider: 'osm' } })))
      .to.deep.equal({ version: 1, mobile: { mapProvider: 'osm' } });
  });

  it('validates mode state objects and size', () => {
    expect(validateUiStateForMode({ a: 1 })).to.equal(null);
    expect(validateUiStateForMode(null)).to.contain('object');
    expect(validateUiStateForMode([])).to.contain('object');

    const tooBig = { value: 'x'.repeat(MAX_UI_STATE_JSON_LENGTH + 1) };
    expect(validateUiStateForMode(tooBig)).to.contain('too large');
  });

  it('merges one mode without touching the other mode', () => {
    const merged = mergeUiStateMode(
      { desktop: { mapProvider: 'google' }, mobile: { mapProvider: 'osm' } },
      'desktop',
      { mapProvider: 'cesium', mapStatsVisible: false }
    );

    expect(merged).to.deep.equal({
      version: 1,
      desktop: { mapProvider: 'cesium', mapStatsVisible: false },
      mobile: { mapProvider: 'osm' }
    });
  });
});
