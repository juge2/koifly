/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import {
  filterStatsFlights,
  getMonthsInDateRange,
  getSelectFilterValues,
  isActiveStatsFilter,
  normalizeStatsFilters,
  resolveStatsDateFilter
} from '../../src/utils/stats-filters';


describe('stats filters', () => {
  const flights = [
    {
      id: 1,
      dateNum: 20250115,
      siteName: 'Alpha',
      pilotName: 'Pilot',
      gliderName: 'Wing'
    },
    {
      id: 2,
      dateNum: 20260615,
      siteName: 'Beta',
      pilotName: 'Pilot',
      gliderName: 'Discus'
    },
    {
      id: 3,
      dateNum: 20261220,
      siteName: 'Alpha',
      pilotName: 'Buddy',
      gliderName: 'Wing'
    }
  ];
  const now = new Date(2026, 11, 27);

  it('detects active filter values', () => {
    expect(isActiveStatsFilter(undefined)).to.equal(false);
    expect(isActiveStatsFilter('All')).to.equal(false);
    expect(isActiveStatsFilter([])).to.equal(false);
    expect(isActiveStatsFilter('   ')).to.equal(false);
    expect(isActiveStatsFilter({ from: '', to: '' })).to.equal(false);
    expect(isActiveStatsFilter({ from: '', to: undefined })).to.equal(false);
    expect(isActiveStatsFilter([ 'Alpha' ])).to.equal(true);
    expect(isActiveStatsFilter('Alpha')).to.equal(true);
    expect(isActiveStatsFilter({ from: '20260101', to: '' })).to.equal(true);
    expect(isActiveStatsFilter({ shortcut: 'lastYear' })).to.equal(true);
  });

  it('normalizes stored filters by dropping empty values', () => {
    expect(normalizeStatsFilters(null)).to.deep.equal({});
    expect(normalizeStatsFilters([])).to.deep.equal({});
    expect(normalizeStatsFilters({
      siteName: [ 'Alpha' ],
      pilotName: 'All',
      gliderName: [],
      formattedDate: { from: '', to: '' },
      unknown: 'ignored'
    })).to.deep.equal({ siteName: [ 'Alpha' ] });
    expect(normalizeStatsFilters({
      formattedDate: { shortcut: 'oneYear' },
      pilotName: [ 'Pilot' ]
    })).to.deep.equal({
      formattedDate: { shortcut: 'oneYear' },
      pilotName: [ 'Pilot' ]
    });
  });

  it('returns select filter values as arrays or null', () => {
    expect(getSelectFilterValues(null)).to.equal(null);
    expect(getSelectFilterValues('All')).to.equal(null);
    expect(getSelectFilterValues([])).to.equal(null);
    expect(getSelectFilterValues('   ')).to.equal(null);
    expect(getSelectFilterValues('Alpha')).to.deep.equal([ 'Alpha' ]);
    expect(getSelectFilterValues(['Alpha', '', 'Beta'])).to.deep.equal(['Alpha', 'Beta']);
  });

  it('resolves shortcut and custom date ranges', () => {
    expect(resolveStatsDateFilter(null, now)).to.equal(null);
    expect(resolveStatsDateFilter('All', now)).to.equal(null);
    expect(resolveStatsDateFilter({ shortcut: 'thisYearSoFar' }, now)).to.deep.equal({
      from: 20260101,
      to: 20261227
    });
    expect(resolveStatsDateFilter({ from: '20250101', to: '20251231' }, now)).to.deep.equal({
      from: 20250101,
      to: 20251231
    });
    expect(resolveStatsDateFilter({ from: '', to: '20260601' }, now)).to.deep.equal({
      from: null,
      to: 20260601
    });
    expect(resolveStatsDateFilter({ from: '', to: '' }, now)).to.equal(null);
  });

  it('filters flights by site, pilot, glider and date', () => {
    const all = filterStatsFlights(flights, {}, now);
    expect(all.map(flight => flight.id)).to.deep.equal([1, 2, 3]);

    expect(filterStatsFlights(flights, { siteName: [ 'Alpha' ] }, now)
      .map(flight => flight.id)).to.deep.equal([1, 3]);
    expect(filterStatsFlights(flights, { siteName: ['Alpha', 'Beta'] }, now))
      .to.have.lengthOf(3);
    expect(filterStatsFlights(flights, { pilotName: [ 'Pilot' ] }, now)
      .map(flight => flight.id)).to.deep.equal([1, 2]);
    expect(filterStatsFlights(flights, { gliderName: [ 'Wing' ] }, now)
      .map(flight => flight.id)).to.deep.equal([1, 3]);
    expect(filterStatsFlights(flights, {
      formattedDate: { from: '20260101', to: '20261101' }
    }, now).map(flight => flight.id)).to.deep.equal([ 2 ]);
    expect(filterStatsFlights(flights, {
      formattedDate: { shortcut: 'thisYearSoFar' }
    }, now).map(flight => flight.id)).to.deep.equal([2, 3]);
    expect(filterStatsFlights(flights, {
      formattedDate: { from: '20260620', to: '' }
    }, now).map(flight => flight.id)).to.deep.equal([ 3 ]);
    expect(filterStatsFlights(flights, {
      siteName: [ 'Alpha' ],
      pilotName: [ 'Pilot' ]
    }, now).map(flight => flight.id)).to.deep.equal([ 1 ]);
  });

  it('lists calendar months in a date range', () => {
    expect(getMonthsInDateRange({ from: 20251115, to: 20260203 })).to.deep.equal([
      { year: 2025, month: 11 },
      { year: 2025, month: 12 },
      { year: 2026, month: 1 },
      { year: 2026, month: 2 }
    ]);
    expect(getMonthsInDateRange({ from: 20260601, to: 20260630 })).to.deep.equal([
      { year: 2026, month: 6 }
    ]);
    expect(getMonthsInDateRange({ from: null, to: 20260630 })).to.deep.equal([]);
    expect(getMonthsInDateRange(null)).to.deep.equal([]);
  });
});
