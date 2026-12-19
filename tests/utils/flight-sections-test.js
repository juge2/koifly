/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import Sinon from 'sinon';
import uiStateService from '../../src/services/ui-state-service';
import {
  DEFAULT_FLIGHT_SECTION_ORDER,
  FLIGHT_SECTION_ORDER_STORAGE_KEY,
  normalizeFlightSectionOrder,
  readFlightSectionOrder,
  reorderFlightSectionOrder,
  writeFlightSectionOrder
} from '../../src/utils/flight-sections';


const createStorageMock = () => {
  const data = {};
  return {
    getItem: key => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
    removeItem: key => {
      delete data[key];
    }
  };
};


describe('flight section order helpers', () => {
  beforeEach(() => {
    uiStateService.reset();
    Object.defineProperty(window, 'localStorage', {
      value: createStorageMock(),
      configurable: true,
      writable: true
    });
  });

  afterEach(() => {
    uiStateService.reset();
    Sinon.restore();
  });

  it('normalizes stored orders and appends missing default sections', () => {
    expect(normalizeFlightSectionOrder(null)).to.deep.equal(DEFAULT_FLIGHT_SECTION_ORDER);
    expect(normalizeFlightSectionOrder(['map', 'map', 'unknown', 'baseStats']))
      .to.deep.equal([
        'map',
        'baseStats',
        'inflightNotes',
        'media',
        'xcScore',
        'thermals',
        'circles',
        'charts'
      ]);
  });

  it('inserts the media section directly below notes for saved legacy orders', () => {
    expect(normalizeFlightSectionOrder([
      'charts',
      'map',
      'baseStats',
      'inflightNotes',
      'xcScore'
    ])).to.deep.equal([
      'charts',
      'map',
      'baseStats',
      'inflightNotes',
      'media',
      'xcScore',
      'thermals',
      'circles'
    ]);
  });

  it('reads and writes the order in the shared UI state', () => {
    expect(readFlightSectionOrder()).to.deep.equal(DEFAULT_FLIGHT_SECTION_ORDER);

    const customOrder = ['chars', 'map'];
    writeFlightSectionOrder(customOrder);
    expect(uiStateService.getSetting('flightSectionsOrder'))
      .to.deep.equal([
        'map',
        'baseStats',
        'inflightNotes',
        'media',
        'xcScore',
        'thermals',
        'circles',
        'charts'
      ]);
    expect(readFlightSectionOrder()[0]).to.equal('map');
    expect(window.localStorage.getItem(FLIGHT_SECTION_ORDER_STORAGE_KEY)).to.equal(null);
  });

  it('reads a legacy localStorage order until migrated', () => {
    window.localStorage.setItem(FLIGHT_SECTION_ORDER_STORAGE_KEY, JSON.stringify(['charts', 'map']));

    expect(readFlightSectionOrder()[0]).to.equal('charts');
  });

  it('reorders sections by moving the dragged section to the target position', () => {
    const order = DEFAULT_FLIGHT_SECTION_ORDER;
    expect(reorderFlightSectionOrder(order, 'charts', 'baseStats')[0]).to.equal('charts');
    expect(reorderFlightSectionOrder(order, 'baseStats', 'map')).to.deep.equal([
      'inflightNotes',
      'media',
      'xcScore',
      'thermals',
      'circles',
      'map',
      'baseStats',
      'charts'
    ]);
    expect(reorderFlightSectionOrder(order, 'baseStats', 'baseStats'))
      .to.deep.equal(DEFAULT_FLIGHT_SECTION_ORDER);
    expect(reorderFlightSectionOrder(order, 'unknown', 'map'))
      .to.deep.equal(DEFAULT_FLIGHT_SECTION_ORDER);
  });
});
