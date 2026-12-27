import { expect } from 'chai';
import {
  DATE_FILTER_SHORTCUTS,
  getDateShortcutLabel,
  isDateShortcutValue,
  resolveDateShortcut
} from '../../src/utils/date-filter-shortcuts';


describe('date filter shortcuts', () => {
  const now = new Date(2026, 11, 27);

  it('resolves calendar shortcuts from local dates', () => {
    expect(resolveDateShortcut('thisYearSoFar', now)).to.deep.equal({
      from: 20260101,
      to: 20261227
    });
    expect(resolveDateShortcut('oneYear', now)).to.deep.equal({
      from: 20251227,
      to: 20261227
    });
    expect(resolveDateShortcut('sixMonths', now)).to.deep.equal({
      from: 20260627,
      to: 20261227
    });
    expect(resolveDateShortcut('lastYear', now)).to.deep.equal({
      from: 20250101,
      to: 20251231
    });
  });

  it('clamps month offsets at the end of shorter months', () => {
    expect(resolveDateShortcut('oneYear', new Date(2024, 1, 29))).to.deep.equal({
      from: 20230228,
      to: 20240229
    });
  });

  it('recognizes shortcut values and exposes labels', () => {
    expect(DATE_FILTER_SHORTCUTS.map(shortcut => shortcut.label)).to.deep.equal([
      'This year so far',
      'One year',
      '6 months',
      'Last year'
    ]);
    expect(getDateShortcutLabel('lastYear')).to.equal('Last year');
    expect(getDateShortcutLabel('unknown')).to.equal(null);
    expect(isDateShortcutValue({ shortcut: 'oneYear' })).to.equal(true);
    expect(isDateShortcutValue({ from: '20260101', to: '20261231' })).to.equal(false);
    expect(resolveDateShortcut('unknown', now)).to.equal(null);
  });
});
