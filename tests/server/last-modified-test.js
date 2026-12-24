import { expect } from 'chai';
import {
  normalizeLastModified,
  parseLastModifiedQuery
} from '../../src/server/helpers/last-modified';


describe('lastModified validation', () => {
  it('accepts valid ISO timestamps and Date instances', () => {
    const normalized = normalizeLastModified('2026-03-01T10:00:00.000Z');
    expect(normalized).to.be.instanceOf(Date);
    expect(normalized.toISOString()).to.equal('2026-03-01T10:00:00.000Z');

    expect(normalizeLastModified('2026-03-01T12:00:00+02:00').toISOString())
      .to.equal('2026-03-01T10:00:00.000Z');

    const date = new Date('2026-03-01T10:00:00.000Z');
    const copy = normalizeLastModified(date);
    expect(copy.toISOString()).to.equal(date.toISOString());
    expect(copy).to.not.equal(date);
  });

  it('treats malformed, impossible and oversized values as missing', () => {
    expect(normalizeLastModified('not-a-date')).to.equal(null);
    expect(normalizeLastModified('')).to.equal(null);
    expect(normalizeLastModified('   ')).to.equal(null);
    expect(normalizeLastModified(null)).to.equal(null);
    expect(normalizeLastModified(12345)).to.equal(null);
    expect(normalizeLastModified({})).to.equal(null);
    expect(normalizeLastModified(new Date('invalid'))).to.equal(null);
    expect(normalizeLastModified('2026-02-30T10:00:00.000Z')).to.equal(null);
    expect(normalizeLastModified('2026-13-01T10:00:00.000Z')).to.equal(null);
    expect(normalizeLastModified('2026-03-01T25:00:00.000Z')).to.equal(null);
    expect(normalizeLastModified('2026-03-01T10:00:00.000Z-extra-long-suffix')).to.equal(null);
    expect(normalizeLastModified('%'.repeat(100))).to.equal(null);
  });

  it('parses raw and JSON-quoted GET query values', () => {
    expect(parseLastModifiedQuery('2026-03-01T10:00:00.000Z').toISOString())
      .to.equal('2026-03-01T10:00:00.000Z');
    expect(parseLastModifiedQuery('"2026-03-01T10:00:00.000Z"').toISOString())
      .to.equal('2026-03-01T10:00:00.000Z');
    expect(parseLastModifiedQuery('"not-a-date"')).to.equal(null);
    expect(parseLastModifiedQuery('"')).to.equal(null);
    expect(parseLastModifiedQuery(undefined)).to.equal(null);
  });
});
