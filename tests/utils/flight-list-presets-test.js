import { expect } from 'chai';
import {
  CURRENT_PILOT_MARKER,
  DEFAULT_FLIGHT_LIST_PRESET_ID,
  buildFlightListPreset,
  createDefaultFlightListPreset,
  getDefaultPresetName,
  getNextPresetId,
  normalizeFlightListPresets,
  resolvePresetFilters
} from '../../src/utils/flight-list-presets';


describe('flight list presets', () => {
  it('seeds the default Me / This year preset only when no setting exists', () => {
    const seeded = normalizeFlightListPresets(undefined);

    expect(seeded).to.deep.equal([ createDefaultFlightListPreset() ]);
    expect(seeded[0].id).to.equal(DEFAULT_FLIGHT_LIST_PRESET_ID);
    expect(seeded[0].name).to.equal('Me / This year');
    expect(seeded[0].hiddenColumns).to.equal(null);
    expect(seeded[0].columnOrder).to.deep.equal([]);
    expect(seeded[0].columnFilters).to.deep.equal({
      formattedDate: { shortcut: 'thisYearSoFar' },
      pilotName: [ CURRENT_PILOT_MARKER ]
    });

    expect(normalizeFlightListPresets([])).to.deep.equal([]);
  });

  it('resolves the current pilot marker when a preset is applied', () => {
    const preset = createDefaultFlightListPreset();

    expect(resolvePresetFilters(preset.columnFilters, 'Pilot One')).to.deep.equal({
      formattedDate: { shortcut: 'thisYearSoFar' },
      pilotName: [ 'Pilot One' ]
    });
    expect(resolvePresetFilters(preset.columnFilters, null)).to.deep.equal({
      formattedDate: { shortcut: 'thisYearSoFar' }
    });
  });

  it('captures current view snapshots without sharing mutable references', () => {
    const hiddenColumns = [ 'formattedAltitude' ];
    const columnOrder = ['siteName', 'formattedDate'];
    const columnFilters = { formattedDate: { shortcut: 'lastYear' } };
    const preset = buildFlightListPreset({
      id: 'one',
      name: 'Last year',
      hiddenColumns,
      columnOrder,
      columnFilters
    });

    hiddenColumns.push('other');
    columnOrder.push('other');
    columnFilters.formattedDate.shortcut = 'oneYear';

    expect(preset.hiddenColumns).to.deep.equal([ 'formattedAltitude' ]);
    expect(preset.columnOrder).to.deep.equal(['siteName', 'formattedDate']);
    expect(preset.columnFilters).to.deep.equal({
      formattedDate: { shortcut: 'lastYear' }
    });
  });

  it('generates unused preset ids and default names', () => {
    const presets = [
      { id: 'flight-list-preset-1', name: 'View 1' },
      { id: 'flight-list-preset-2', name: 'View 2' }
    ];

    expect(getNextPresetId(presets)).to.equal('flight-list-preset-3');
    expect(getDefaultPresetName(presets)).to.equal('View 3');
  });
});
