/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import {
  STATS_PANE_CATALOG,
  createDefaultStatsLayout,
  getAvailableStatsPanes,
  getStatsPane
} from '../../src/components/stats-views/stats-pane-catalog';
import {
  STATS_GRID_MARGIN,
  addStatsPane,
  areStatsLayoutsEqual,
  buildMobileStatsLayout,
  getStatsGridMetrics,
  getStatsGridWidth,
  normalizeStatsLayout,
  removeStatsPane
} from '../../src/components/stats-views/stats-layout';


describe('stats pane catalog and layout', () => {
  it('has unique pane ids and a valid default layout', () => {
    const ids = STATS_PANE_CATALOG.map(pane => pane.id);
    expect(new Set(ids).size).to.equal(ids.length);

    const defaultLayout = createDefaultStatsLayout();
    defaultLayout.forEach(item => {
      expect(getStatsPane(item.i)).to.be.ok;
      expect(item.x).to.be.at.least(0);
      expect(item.x + item.w).to.be.at.most(12);
      expect(item.y).to.be.at.least(0);
      expect(item.w).to.be.at.least(2);
      expect(item.h).to.be.at.least(2);
    });
  });

  it('seeds the default layout only when no stored array exists', () => {
    expect(normalizeStatsLayout(undefined)).to.deep.equal(createDefaultStatsLayout());
    expect(normalizeStatsLayout('broken')).to.deep.equal(createDefaultStatsLayout());
    expect(normalizeStatsLayout([])).to.deep.equal([]);
  });

  it('normalizes stored entries and drops unknown or duplicate panes', () => {
    const normalized = normalizeStatsLayout([
      { i: 'xcDistanceByTime', x: 99, y: -5, w: 99, h: 99 },
      { i: 'unknownPane', x: 0, y: 0, w: 6, h: 4 },
      { i: 'xcDistanceByTime', x: 0, y: 0, w: 6, h: 4 },
      { i: 'flightsByGlider', x: 'abc', y: 'def', w: '3', h: '2' },
      null
    ]);

    expect(normalized).to.deep.equal([
      { i: 'xcDistanceByTime', x: 0, y: 0, w: 48, h: 24 },
      { i: 'flightsByGlider', x: 0, y: 0, w: 3, h: 2 }
    ]);
  });

  it('adds a pane below the current layout and skips duplicates or unknown ids', () => {
    const layout = [
      { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 }
    ];

    const added = addStatsPane(layout, 'flightsByGlider');
    expect(added).to.deep.equal([
      { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 },
      { i: 'flightsByGlider', x: 0, y: 4, w: 6, h: 4 }
    ]);
    expect(layout).to.have.lengthOf(1);
    expect(addStatsPane(added, 'flightsByGlider')).to.equal(added);
    expect(addStatsPane(added, 'unknown')).to.equal(added);
  });

  it('removes panes without mutating the source layout', () => {
    const layout = createDefaultStatsLayout();
    const next = removeStatsPane(layout, 'maxAltitudeByTime');

    expect(next.some(item => item.i === 'maxAltitudeByTime')).to.equal(false);
    expect(layout.some(item => item.i === 'maxAltitudeByTime')).to.equal(true);
  });

  it('lists catalog panes that are not in the layout', () => {
    const available = getAvailableStatsPanes([
      { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 }
    ]);

    expect(available.some(pane => pane.id === 'flightsBySite')).to.equal(false);
    expect(available.some(pane => pane.id === 'flightsByGlider')).to.equal(true);
  });

  it('flattens the desktop layout into a sorted single-column mobile stack', () => {
    const mobile = buildMobileStatsLayout([
      { i: 'b', x: 6, y: 4, w: 6, h: 5 },
      { i: 'a', x: 0, y: 0, w: 6, h: 4 },
      { i: 'c', x: 0, y: 4, w: 6, h: 4 }
    ]);

    expect(mobile).to.deep.equal([
      { i: 'a', x: 0, y: 0, w: 1, h: 4 },
      { i: 'c', x: 0, y: 4, w: 1, h: 4 },
      { i: 'b', x: 0, y: 8, w: 1, h: 5 }
    ]);
  });

  it('computes default-width columns that can extend up to the viewport width', () => {
    const desktop = getStatsGridMetrics(1920, true);
    expect(desktop.defaultContentWidth).to.equal(1000);
    expect(desktop.defaultGridWidth).to.equal(976);
    expect(desktop.maxContentWidth).to.equal(1880);
    expect(desktop.maxGridWidth).to.equal(1856);
    expect(desktop.columnWidth).to.be.closeTo((976 - 11 * 12) / 12, 0.0001);
    expect(desktop.maxCols).to.be.above(12);

    const defaultWidth = getStatsGridWidth(12, desktop);
    expect(defaultWidth).to.equal(976);

    const extended = getStatsGridWidth(16, desktop);
    expect(extended).to.be.above(defaultWidth);
    expect(extended).to.be.at.most(desktop.maxGridWidth);
    expect(getStatsGridWidth(4, desktop)).to.equal(defaultWidth);
    expect(getStatsGridWidth(100, desktop)).to.be.at.most(desktop.maxGridWidth);

    const medium = getStatsGridMetrics(800, false);
    expect(medium.defaultContentWidth).to.equal(760);
    expect(medium.defaultGridWidth).to.equal(736);
    expect(medium.maxCols).to.equal(12);
    expect(getStatsGridWidth(16, medium)).to.equal(736);
    expect(STATS_GRID_MARGIN).to.equal(12);
  });

  it('compares layouts regardless of item order', () => {
    const left = [
      { i: 'a', x: 0, y: 0, w: 6, h: 4 },
      { i: 'b', x: 6, y: 0, w: 6, h: 4 }
    ];
    const reordered = [left[1], left[0]];

    expect(areStatsLayoutsEqual(left, reordered)).to.equal(true);
    expect(areStatsLayoutsEqual(left, [ left[0] ])).to.equal(false);
    expect(areStatsLayoutsEqual(left, [
      left[0],
      Object.assign({}, left[1], { x: 5 })
    ])).to.equal(false);
  });
});
