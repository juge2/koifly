/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import Sinon from 'sinon';
import FlightModel from '../../src/models/flight';
import dataService from '../../src/services/data-service';


describe('flight list cache version', () => {
  afterEach(() => {
    Sinon.restore();
  });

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

  it('includes pilot units, sites, gliders and store revision in the cache context', () => {
    const store = {
      1: { id: 1, updatedAt: '2026-01-01T10:00:00.000Z' }
    };
    const makeContext = () => ({
      revision: 1,
      pilot: {
        altitudeUnit: 'meters',
        distanceUnit: 'kilometers'
      },
      sites: {
        3: { id: 3, name: 'Home site', updatedAt: '2026-01-01T10:00:00.000Z' }
      },
      gliders: {
        4: { id: 4, name: 'Own glider', updatedAt: '2026-01-01T10:00:00.000Z' }
      }
    });

    const version = FlightModel._getStoreVersion(store, makeContext());

    let context = makeContext();
    context.pilot.altitudeUnit = 'feet';
    expect(FlightModel._getStoreVersion(store, context)).to.not.equal(version);

    context = makeContext();
    context.pilot.distanceUnit = 'miles';
    expect(FlightModel._getStoreVersion(store, context)).to.not.equal(version);

    context = makeContext();
    context.sites[3].name = 'Renamed site';
    expect(FlightModel._getStoreVersion(store, context)).to.not.equal(version);

    context = makeContext();
    context.gliders[4].updatedAt = '2026-02-01T10:00:00.000Z';
    expect(FlightModel._getStoreVersion(store, context)).to.not.equal(version);

    context = makeContext();
    context.revision = 2;
    expect(FlightModel._getStoreVersion(store, context)).to.not.equal(version);
  });

  it('increments the store revision on emit and clearStore', () => {
    const clock = Sinon.useFakeTimers();
    try {
      const beforeEmit = dataService.storeRevision;
      dataService.emit();
      expect(dataService.storeRevision).to.equal(beforeEmit + 1);
      clock.tick(0);

      const originalStore = Object.assign({}, dataService.store);
      const originalLastModified = dataService.lastModified;
      try {
        const beforeClear = dataService.storeRevision;
        dataService.clearStore();
        expect(dataService.storeRevision).to.equal(beforeClear + 1);
      } finally {
        Object.assign(dataService.store, originalStore);
        dataService.lastModified = originalLastModified;
      }
    } finally {
      clock.restore();
    }
  });
});
