/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import { createDefaultStatsLayout } from '../../src/components/stats-views/stats-pane-catalog';
import {
  CURRENT_PILOT_MARKER,
  DEFAULT_STATS_VIEW_PRESET_ID,
  buildStatsViewPreset,
  createDefaultStatsViewPreset,
  getDefaultPresetName,
  getNextStatsViewPresetId,
  normalizeStatsPaneAggregations,
  normalizeStatsPaneOverlays,
  normalizeStatsViewPresets,
  resolvePresetFilters
} from '../../src/utils/stats-view-presets';


describe('stats view presets', () => {
  it('seeds the default Me / This year preset only when no setting exists', () => {
    const seeded = normalizeStatsViewPresets(undefined);

    expect(seeded).to.deep.equal([ createDefaultStatsViewPreset() ]);
    expect(seeded[0].id).to.equal(DEFAULT_STATS_VIEW_PRESET_ID);
    expect(seeded[0].name).to.equal('Me / This year');
    expect(seeded[0].layout).to.deep.equal(createDefaultStatsLayout());
    expect(seeded[0].filters).to.deep.equal({
      pilotName: [ CURRENT_PILOT_MARKER ],
      formattedDate: { shortcut: 'thisYearSoFar' }
    });
    expect(seeded[0].aggregations).to.deep.equal({});
    expect(seeded[0].overlays).to.deep.equal({});

    expect(normalizeStatsViewPresets([])).to.deep.equal([]);
  });

  it('normalizes stored presets, layouts and filters', () => {
    expect(normalizeStatsViewPresets([
      {
        id: 'a',
        name: '  ',
        layout: [
          { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 },
          { i: 'unknownPane', x: 0, y: 0, w: 6, h: 4 }
        ],
        filters: {
          siteName: [ 'Alpha' ],
          pilotName: 'All',
          formattedDate: { shortcut: 'lastYear' }
        }
      },
      {
        id: 'b',
        name: 'All panes removed',
        layout: [],
        filters: {}
      },
      { name: 'Missing id' },
      null
    ])).to.deep.equal([
      {
        id: 'a',
        name: 'Unnamed view',
        layout: [ { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 } ],
        filters: {
          siteName: [ 'Alpha' ],
          formattedDate: { shortcut: 'lastYear' }
        },
        aggregations: {},
        overlays: {}
      },
      {
        id: 'b',
        name: 'All panes removed',
        layout: [],
        filters: {},
        aggregations: {},
        overlays: {}
      }
    ]);
  });

  it('resolves the current pilot marker at apply time and keeps date shortcuts', () => {
    const preset = createDefaultStatsViewPreset();

    expect(resolvePresetFilters(preset.filters, 'Pilot One')).to.deep.equal({
      pilotName: [ 'Pilot One' ],
      formattedDate: { shortcut: 'thisYearSoFar' }
    });
    expect(resolvePresetFilters(preset.filters, null)).to.deep.equal({
      formattedDate: { shortcut: 'thisYearSoFar' }
    });
  });

  it('captures current layout and filters without sharing references', () => {
    const layout = [ { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 } ];
    const filters = {
      siteName: [ 'Alpha' ],
      pilotName: ['Pilot One', 'Buddy'],
      formattedDate: { from: '20260101', to: '' }
    };

    const preset = buildStatsViewPreset({
      id: 'one',
      name: 'My view',
      layout,
      filters,
      aggregations: { airtimeByTime: 'avg' },
      overlays: { airtimeByTime: ['avg', 'max'] },
      currentPilotName: 'Pilot One'
    });

    layout[0].w = 12;
    filters.siteName.push('Beta');
    filters.formattedDate.to = '20261231';

    expect(preset).to.deep.equal({
      id: 'one',
      name: 'My view',
      layout: [ { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 } ],
      filters: {
        siteName: [ 'Alpha' ],
        pilotName: [CURRENT_PILOT_MARKER, 'Buddy'],
        formattedDate: { from: '20260101', to: '' }
      },
      aggregations: { airtimeByTime: 'avg' },
      overlays: { airtimeByTime: ['avg', 'max'] }
    });
  });

  it('leaves non-current pilot names untouched when saving', () => {
    const preset = buildStatsViewPreset({
      id: 'one',
      name: 'Buddy view',
      layout: createDefaultStatsLayout(),
      filters: { pilotName: [ 'Buddy' ] },
      currentPilotName: 'Pilot One'
    });

    expect(preset.filters).to.deep.equal({ pilotName: [ 'Buddy' ] });
  });

  it('normalizes per-pane overlay choices', () => {
    expect(normalizeStatsPaneOverlays(null)).to.deep.equal({});
    expect(normalizeStatsPaneOverlays([])).to.deep.equal({});
    expect(normalizeStatsPaneOverlays({
      airtimeBySite: [ 'sum' ],
      airtimeByTime: ['avg', 'avg', 'sum', 'bad'],
      flightCountByTime: [ 'avg' ],
      maxAltitudeByTime: ['sum', 'max'],
      flightsByGlider: [ 'sum' ]
    })).to.deep.equal({
      airtimeByTime: ['avg', 'sum'],
      maxAltitudeByTime: [ 'max' ],
      flightsByGlider: [ 'sum' ]
    });
  });

  it('normalizes per-pane aggregation overrides', () => {
    expect(normalizeStatsPaneAggregations(null)).to.deep.equal({});
    expect(normalizeStatsPaneAggregations([])).to.deep.equal({});
    expect(normalizeStatsPaneAggregations({
      airtimeByTime: 'avg',
      flightCountByTime: 'avg',
      unknownPane: 'max',
      maxAltitudeByTime: 'sum',
      xcDistanceByTime: 'max'
    })).to.deep.equal({
      airtimeByTime: 'avg',
      xcDistanceByTime: 'max'
    });
  });

  it('generates unused ids and default names', () => {
    const presets = [
      { id: 'stats-view-preset-1', name: 'View 1' },
      { id: 'stats-view-preset-2', name: 'View 2' }
    ];

    expect(getNextStatsViewPresetId(presets)).to.equal('stats-view-preset-3');
    expect(getNextStatsViewPresetId([])).to.equal('stats-view-preset-1');
    expect(getDefaultPresetName(presets)).to.equal('View 3');
  });
});
