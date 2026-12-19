/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import Sinon from 'sinon';
import ajaxService from '../../src/services/ajax-service';
import uiStateService from '../../src/services/ui-state-service';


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


describe('uiStateService', () => {
  let isMobile;
  let originalMatchMedia;
  let originalLocalStorage;
  let originalSessionStorage;

  beforeEach(() => {
    isMobile = false;
    originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    originalLocalStorage = Object.getOwnPropertyDescriptor(window, 'localStorage');
    originalSessionStorage = Object.getOwnPropertyDescriptor(window, 'sessionStorage');

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => ({ matches: isMobile })
    });
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      writable: true,
      value: createStorageMock()
    });
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      writable: true,
      value: createStorageMock()
    });
    Sinon.stub(ajaxService, 'post').resolves({});
  });

  afterEach(() => {
    uiStateService.reset({ clearLocal: true });
    Sinon.restore();
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    } else {
      delete window.matchMedia;
    }
    if (originalLocalStorage) {
      Object.defineProperty(window, 'localStorage', originalLocalStorage);
    }
    if (originalSessionStorage) {
      Object.defineProperty(window, 'sessionStorage', originalSessionStorage);
    }
  });

  it('loads separate state for desktop and mobile modes', () => {
    uiStateService.setPilot({
      id: 1,
      uiState: {
        version: 1,
        desktop: {
          flightListHiddenColumns: [ 'pilotName' ],
          flightListFilters: { siteName: [ 'Alpha' ] }
        },
        mobile: {
          flightListHiddenColumns: [ 'formattedAltitude' ],
          mapProvider: 'osm'
        }
      }
    });

    expect(uiStateService.getViewMode()).to.equal('desktop');
    expect(uiStateService.getSetting('flightListHiddenColumns')).to.deep.equal([ 'pilotName' ]);
    expect(uiStateService.getSetting('flightListFilters')).to.deep.equal({ siteName: [ 'Alpha' ] });

    isMobile = true;
    expect(uiStateService.getViewMode()).to.equal('mobile');
    expect(uiStateService.getSetting('flightListHiddenColumns')).to.deep.equal([ 'formattedAltitude' ]);
    expect(uiStateService.getSetting('mapProvider')).to.equal('osm');
    expect(uiStateService.getSetting('flightListFilters', {})).to.deep.equal({});
  });

  it('saves changes only for the active mode without localStorage mirrors', async () => {
    uiStateService.setPilot({
      id: 2,
      uiState: {
        version: 1,
        desktop: { flightListHiddenColumns: [ 'siteName' ] },
        mobile: { flightListHiddenColumns: [ 'gliderName' ] }
      }
    });

    uiStateService.setSetting('flightListHiddenColumns', ['pilotName', 'tags']);
    await uiStateService.flush();

    expect(ajaxService.post).to.have.been.calledOnce;
    expect(ajaxService.post.firstCall.args[0]).to.equal('/api/ui-state');
    expect(ajaxService.post.firstCall.args[1].mode).to.equal('desktop');
    expect(ajaxService.post.firstCall.args[1].state.flightListHiddenColumns)
      .to.deep.equal(['pilotName', 'tags']);
    expect(window.localStorage.getItem('koifly-flight-hidden-columns')).to.equal(null);

    isMobile = true;
    expect(uiStateService.getSetting('flightListHiddenColumns')).to.deep.equal([ 'gliderName' ]);

    uiStateService.setSetting('mapProvider', 'osm');
    await uiStateService.flush();

    expect(ajaxService.post).to.have.been.calledTwice;
    expect(ajaxService.post.secondCall.args[1].mode).to.equal('mobile');
    expect(ajaxService.post.secondCall.args[1].state).to.deep.equal({
      flightListHiddenColumns: [ 'gliderName' ],
      mapProvider: 'osm'
    });

    isMobile = false;
    expect(uiStateService.getSetting('flightListHiddenColumns')).to.deep.equal(['pilotName', 'tags']);
    expect(uiStateService.getSetting('mapProvider', null)).to.equal(null);
  });

  it('migrates legacy localStorage settings into both modes and clears them after save', async () => {
    window.localStorage.setItem('koifly-flight-column-filters', JSON.stringify({ siteName: [ 'Alpha' ] }));
    window.localStorage.setItem('koifly-flight-map-provider', 'osm');

    uiStateService.setPilot({ id: 3, uiState: null });
    await uiStateService.flush();

    expect(uiStateService.getSetting('flightListFilters')).to.deep.equal({ siteName: [ 'Alpha' ] });
    expect(uiStateService.getSetting('mapProvider')).to.equal('osm');

    const modes = ajaxService.post.getCalls().map(call => call.args[1].mode).sort();
    expect(modes).to.deep.equal(['desktop', 'mobile']);
    ajaxService.post.getCalls().forEach(call => {
      expect(call.args[1].state).to.deep.equal({
        flightListFilters: { siteName: [ 'Alpha' ] },
        mapProvider: 'osm'
      });
    });
    expect(window.localStorage.getItem('koifly-flight-column-filters')).to.equal(null);
    expect(window.localStorage.getItem('koifly-flight-map-provider')).to.equal(null);
    expect(window.localStorage.getItem('koifly-ui-state-legacy-owner')).to.equal(null);
  });

  it('does not migrate another pilot legacy preferences into a new account', () => {
    window.localStorage.setItem('koifly-flight-column-filters', JSON.stringify({ siteName: [ 'Alpha' ] }));

    uiStateService.setPilot({ id: 10, uiState: null });
    expect(uiStateService.getSetting('flightListFilters')).to.deep.equal({ siteName: [ 'Alpha' ] });
    expect(window.localStorage.getItem('koifly-ui-state-legacy-owner')).to.equal('10');

    // Simulate session expiry without an explicit logout, then another account.
    uiStateService.reset();
    uiStateService.setPilot({ id: 11, uiState: null });

    expect(uiStateService.getSetting('flightListFilters', {})).to.deep.equal({});
    expect(ajaxService.post).to.not.have.been.called;
  });

  it('keeps settings in memory before a pilot is attached without writing localStorage', () => {
    uiStateService.setSetting('mapStatsVisible', false);

    expect(ajaxService.post).to.not.have.been.called;
    expect(window.localStorage.getItem('koifly-map-stats-visible')).to.equal(null);
    expect(uiStateService.getSetting('mapStatsVisible', null)).to.equal(false);
  });
});
