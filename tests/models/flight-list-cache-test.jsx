/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import FlightModel from '../../src/models/flight';


describe('flight list cache version', () => {
  it('changes when a record other than the last one is updated', () => {
    const store = {
      1: { id: 1, updatedAt: '2026-01-01T10:00:00.000Z' },
      2: { id: 2, updatedAt: '2026-02-01T10:00:00.000Z' }
    };

    const before = FlightModel._getStoreVersion(store);
    store[1].updatedAt = '2026-03-01T10:00:00.000Z';

    expect(FlightModel._getStoreVersion(store)).to.not.equal(before);
    expect(FlightModel._getStoreVersion(store)).to.equal('2:2026-03-01T10:00:00.000Z');
  });

  it('keeps the version stable when nothing changes', () => {
    const store = { 1: { updatedAt: '2026-01-01T10:00:00.000Z' } };

    expect(FlightModel._getStoreVersion(store)).to.equal(FlightModel._getStoreVersion(store));
  });

  it('handles an empty store', () => {
    expect(FlightModel._getStoreVersion({})).to.equal('empty');
  });
});
