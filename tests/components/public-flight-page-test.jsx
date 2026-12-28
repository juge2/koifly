/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import mediaService from '../../src/services/media-service';
import PublicFlightPage from '../../src/components/flight-views/public-flight-page';
import publicFlightService from '../../src/services/public-flight-service';
import FlightRoute from '../../src/components/flight-views/flight-route';


function flushPromises() {
  return new Promise(resolve => setTimeout(resolve, 0));
}


const publicPayload = {
  id: 10,
  date: '2026-01-02',
  time: '10:00:00',
  pilotName: 'Bob',
  siteId: 3,
  siteName: 'Alpha',
  site: {
    id: 3,
    name: 'Alpha',
    location: 'Somewhere',
    lat: null,
    lng: null,
    launchAltitude: 900,
    launchType: 'foot',
    remarks: '',
    tags: [ 'alpine' ],
    visibility: 'private'
  },
  gliderName: 'Wing',
  altitude: 1000,
  maxAltitude: 1000,
  minAltitude: 500,
  airtime: 60,
  xcDistance: null,
  tags: [],
  remarks: 'Nice flight',
  igc: null,
  igcFileName: null,
  notes: null,
  terrainProfile: null,
  visibility: 'public',
  groupIds: []
};


describe('PublicFlightPage', () => {
  let originalStore;

  beforeEach(() => {
    originalStore = dataService.store;
    dataService.store = Object.assign({}, originalStore, {
      pilot: null,
      sites: null,
      gliders: null,
      flights: null,
      sharedFlights: null
    });
    Sinon.stub(mediaService, 'fetchFlightMedia').resolves({ media: [], quota: null });
    Sinon.stub(dataService, 'fetchFlightXcScores').resolves({
      profiles: null,
      calculating: false
    });
    Sinon.stub(window, 'scrollTo');
  });

  afterEach(() => {
    cleanup();
    dataService.store = originalStore;
    Sinon.restore();
  });

  it('renders a read-only public flight without login', async () => {
    Sinon.stub(publicFlightService, 'fetchFlight').resolves(publicPayload);

    const { container } = render(
      <MemoryRouter>
        <PublicFlightPage match={{ params: { id: '10' } }}/>
      </MemoryRouter>
    );
    await flushPromises();
    await flushPromises();

    const text = container.textContent;
    expect(text).to.contain('Bob');
    expect(text).to.contain('Alpha');
    expect(text).to.contain('Wing');
    expect(text).to.contain('Nice flight');
    expect(text).to.contain('Somewhere');
    expect(text).to.contain('Public');
    expect(text).to.not.contain('Edit');
  });

  it('shows a not-available message for non-public or missing flights', async () => {
    Sinon.stub(publicFlightService, 'fetchFlight').rejects({
      type: 'recordNotFound',
      message: 'There is no such record in the database.'
    });

    const { getByText } = render(
      <PublicFlightPage match={{ params: { id: '10' } }}/>
    );
    await flushPromises();

    expect(getByText('This flight is not available.')).to.be.ok;
  });
});


describe('FlightRoute authentication choice', () => {
  afterEach(() => {
    Sinon.restore();
  });

  function createRoute() {
    const route = new FlightRoute();
    route.props = { match: { params: { id: '10' } } };
    route.setState = changes => {
      const next = typeof changes === 'function' ? changes(route.state) : changes;
      route.state = Object.assign({}, route.state, next);
    };
    return route;
  }

  it('uses the public flight page for anonymous visitors', () => {
    Sinon.stub(dataService, 'getStoreContent').returns(null);
    Sinon.stub(dataService, 'getLoadingError').returns({
      type: 'authenticationError'
    });
    const route = createRoute();

    route.checkAuth();

    expect(route.state).to.deep.equal({
      authChecked: true,
      isLoggedIn: false
    });
  });

  it('uses the normal flight view for authenticated pilots with own flights', () => {
    Sinon.stub(dataService, 'getStoreContent').returns({ id: 7 });
    const route = createRoute();

    route.checkAuth();

    expect(route.state).to.deep.equal({
      authChecked: true,
      isLoggedIn: true
    });
  });
});
