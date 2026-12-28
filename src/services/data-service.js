import ajaxService from './ajax-service';
import dataServiceConstants from '../constants/data-service-constants';
import errorTypes from '../errors/error-types';
import PubSub from '../utils/pubsub';
import uiStateService from './ui-state-service';


const DataService = function() {
  this.isRequestPending = false;
  this.lastModified = null;
  this.loadingError = null;
  this.storeRevision = 0;
  this.pendingFlightDetailFetches = new Set();
  this.xcScoreCache = {};
  this.pendingXcFetches = {};
  this.store = {
    pilot: null,
    flights: null,
    sites: null,
    gliders: null,
    gliderInspections: null,
    buddies: null,
    groups: null,
    groupInvitations: null,
    sharedFlights: null,
    tagSuggestions: null
  };
};


DataService.prototype.getStoreContent = function(storeKey) {
  return this.store[storeKey];
};

DataService.prototype.getLoadingError = function() {
  return this.loadingError;
};

DataService.prototype.emit = function() {
  this.storeRevision += 1;
  setTimeout(() => PubSub.emit(dataServiceConstants.STORE_MODIFIED_EVENT), 0);
};


/**
 * Requests for all user data and populates store with it
 * @param {boolean} [isRetry] - whether it was the second try to get server data
 */
DataService.prototype.requestServerData = function(isRetry = false) {
  if (this.isRequestPending) {
    return Promise.resolve();
  }

  this.isRequestPending = true;
  return ajaxService
    .get('/api/data', { lastModified: this.lastModified })
    .then(serverResponse => {
      this.isRequestPending = false;
      this.populateStore(serverResponse);
    })
    .catch(error => {
      this.isRequestPending = false;
      this.setLoadingError(error, isRetry);
    });
};


/**
 * Fetches the full record of a single flight (including igc and igcFileName)
 * which was stripped from the list load and merges it into the store.
 * @param {string|number} flightId
 * @returns {Promise} - whether the request was successful
 */
DataService.prototype.fetchFlightDetails = function(flightId) {
  const ownFlight = this.store.flights && this.store.flights[flightId];
  const sharedFlight = this.store.sharedFlights && this.store.sharedFlights[flightId];
  if ((!ownFlight && !sharedFlight) ||
    this.pendingFlightDetailFetches.has(flightId)
  ) {
    return Promise.resolve();
  }

  const targetStore = ownFlight ? 'flights' : 'sharedFlights';
  this.pendingFlightDetailFetches.add(flightId);
  return ajaxService
    .get('/api/flights/' + flightId)
    .then(serverResponse => {
      this.pendingFlightDetailFetches.delete(flightId);

      const existing = this.store[targetStore][flightId] || {};
      const merged = Object.assign({}, existing, serverResponse);
      delete merged._igcLoadFailed;
      this.store[targetStore][flightId] = merged;
      this.emit();
    })
    .catch(() => {
      this.pendingFlightDetailFetches.delete(flightId);
      // Mark the record so the flight won't be re-fetched every render
      if (this.store[targetStore] && this.store[targetStore][flightId]) {
        this.store[targetStore][flightId]._igcLoadFailed = true;
      }
      this.emit();
    });
};


/**
 * Fetches the current terrain profile and refinement progress of a flight and
 * merges them into the store. The server keeps refining the profile in the
 * background and saves a checkpoint after every batch of samples.
 * @param {string|number} flightId
 * @returns {Promise.<object>} - server response with the profile and progress
 */
DataService.prototype.fetchFlightTerrain = function(flightId) {
  return ajaxService
    .get('/api/flights/' + flightId + '/terrain')
    .then(serverResponse => {
      if (!serverResponse || serverResponse.error) {
        return serverResponse;
      }

      const flight = this.store.flights && this.store.flights[flightId];
      if (!flight) {
        return serverResponse;
      }

      const updated = Object.assign({}, flight, {
        terrainRefinementProgress: serverResponse.progress,
        terrainRefinementComplete: serverResponse.complete
      });

      if (serverResponse.terrainProfile) {
        updated.terrainProfile = serverResponse.terrainProfile;
      }
      if (serverResponse.altitudeAboveGround !== null && serverResponse.altitudeAboveGround !== undefined) {
        updated.altitudeAboveGround = serverResponse.altitudeAboveGround;
      }

      this.store.flights[flightId] = updated;
      this.emit();
      return serverResponse;
    });
};


/**
 * Updates a flight's notes in the in-memory store (after media deletion).
 * @param {string|number} flightId
 * @param {object} notes
 */
DataService.prototype.updateFlightNotes = function(flightId, notes) {
  if (!this.store.flights || !this.store.flights[flightId]) {
    return;
  }
  this.store.flights[flightId] = Object.assign({}, this.store.flights[flightId], { notes });
  this.emit();
};


/**
 * Merges flight list summary fields (media/notes columns) into the in-memory
 * store record so list views update without a full reload.
 * @param {string|number} flightId
 * @param {object} summary
 */
DataService.prototype.updateFlightListSummary = function(flightId, summary) {
  if (!this.store.flights || !this.store.flights[flightId] || !summary) {
    return;
  }

  // FlightModel caches the list output by the latest updatedAt, so make sure a
  // local summary change invalidates that cache even if the client clock is
  // behind the server's timestamps.
  let latestUpdatedAt = '';
  Object.keys(this.store.flights).forEach(key => {
    const updatedAt = this.store.flights[key] && this.store.flights[key].updatedAt;
    if (updatedAt && updatedAt > latestUpdatedAt) {
      latestUpdatedAt = updatedAt;
    }
  });
  const now = new Date().toISOString();
  const latestTime = Date.parse(latestUpdatedAt);
  const updatedAt = now > latestUpdatedAt
    ? now
    : new Date((isNaN(latestTime) ? Date.now() : latestTime) + 1).toISOString();

  this.store.flights[flightId] = Object.assign(
    {},
    this.store.flights[flightId],
    summary,
    { updatedAt }
  );
  this.emit();
};


/**
 * Fetches XC scores and optimized routes for a flight. Results are cached per
 * flight so switching profiles does not trigger another request.
 * @param {string|number} flightId
 * @returns {Promise.<{profiles: object[]|null, calculating: boolean}>}
 */
DataService.prototype.fetchFlightXcScores = function(flightId) {
  if (this.xcScoreCache[flightId]) {
    return Promise.resolve({
      profiles: this.xcScoreCache[flightId],
      calculating: false
    });
  }

  if (this.pendingXcFetches[flightId]) {
    return this.pendingXcFetches[flightId];
  }

  const promise = ajaxService
    .send({
      url: '/api/flights/' + flightId + '/xc',
      method: 'get',
      timeout: 20000
    })
    .then(serverResponse => {
      delete this.pendingXcFetches[flightId];
      const profiles = serverResponse ? serverResponse.profiles : null;
      if (profiles !== null && profiles !== undefined) {
        this.xcScoreCache[flightId] = profiles;
      }
      return serverResponse;
    })
    .catch(error => {
      delete this.pendingXcFetches[flightId];
      throw error;
    });

  this.pendingXcFetches[flightId] = promise;
  return promise;
};


/**
 * Logs out user
 * basically requests server to delete cookie since it couldn't be done from script
 * @returns {Promise} - whether logout was successful
 */
DataService.prototype.logout = function() {
  return uiStateService
    .flush()
    .catch(() => {})
    .then(() => ajaxService.post('/api/logout'))
    .then(() => {
      this.clearStore();
      uiStateService.reset({ clearLocal: true });
      this.emit();
    });
};


/**
 * Sends data to server
 * if success server responds with user data which was modified since lastModified
 * (in most cases should be only the data we send)
 * then populates store with new data
 * @param {Object} data
 * @param {string} dataType - one of 'flight', 'site', 'glider', 'pilot'
 * @returns {Promise} - whether request was successful
 */
DataService.prototype.saveData = function(data, dataType) {
  if (dataType === 'flight' && data.id) {
    delete this.xcScoreCache[data.id];
  }

  data = {
    data: data,
    dataType: dataType,
    lastModified: this.lastModified,
    pilotId: this.store.pilot ? this.store.pilot.id : null
  };

  return ajaxService
    .post('/api/data', data)
    .then(serverResponse => {
      this.populateStore(serverResponse);
      return serverResponse;
    });
};


/**
 *
 * @param {Object} pilotCredentials
 *   @param {string} pilotCredentials.email
 *   @param {string} pilotCredentials.password
 *   @param {boolean} pilotCredentials.isSubscribed
 *
 * @returns {Promise} - whether request was successful
 */
DataService.prototype.createPilot = function(pilotCredentials) {
  return ajaxService
    .post('/api/signup', pilotCredentials)
    .then(newPilotInfo => {
      this.clearStore();
      this.addPilotInfo(newPilotInfo);
      this.initializeStore();
      this.emit();
    });
};


/**
 *
 * @param {Object} pilotCredentials
 *   @param {string} pilotCredentials.email
 *   @param {string} pilotCredentials.password
 *
 * @returns {Promise} - whether request was successful
 */
DataService.prototype.loginPilot = function(pilotCredentials) {
  // We are sending lastModified date along with user's credentials
  // in case if user was logged out due to expiring cookie and still has data in js
  // this saves amount of data sending between server and client
  const data = Object.assign({}, pilotCredentials, { lastModified: null });

  return ajaxService
    .post('/api/login', data)
    .then(serverResponse => {
      this.clearStore();
      this.populateStore(serverResponse);
    });
};


/**
 *
 * @param {string} currentPassword
 * @param {string} nextPassword
 * @returns {Promise} - whether request was successful
 */
DataService.prototype.changePassword = function(currentPassword, nextPassword) {
  const passwords = {
    currentPassword: currentPassword,
    nextPassword: nextPassword,
    pilotId: this.store.pilot ? this.store.pilot.id : null
  };

  return ajaxService.post('/api/change-password', passwords);
};


DataService.prototype.sendVerificationEmail = function() {
  return ajaxService.post('/api/resend-auth-token');
};


DataService.prototype.sendOneTimeLoginEmail = function(email) {
  return ajaxService.post('/api/one-time-login', { email: email });
};


DataService.prototype.sendInitiateResetPasswordEmail = function(email) {
  return ajaxService.post('/api/initiate-reset-password', { email: email });
};


/**
 *
 * @param {string} nextPassword
 * @param {string} pilotId - taken from the url user got in his email
 * @param {string} authToken - taken from the url user got in his email
 * @returns {Promise} - whether request was successful
 */
DataService.prototype.resetPassword = function(nextPassword, pilotId, authToken) {
  const data = {
    password: nextPassword,
    pilotId: pilotId,
    authToken: authToken
  };

  return ajaxService
    .post('/api/reset-password', data)
    .then(serverResponse => this.populateStore(serverResponse));
};

/**
 * Uploads flights data from a file and updates this store data with newly created one when request succeeds.
 * @param {string} dataUri – Result of uploading data with FileReader.
 * @return {Promise.<{flightsNum: number, sitesNum: number, glidersNum: number}>} – Promise resolved with counts of how
 * many flights, sites, gliders were created.
 */
DataService.prototype.importFlights = function(dataUri) {
  return ajaxService
    .post('/api/import-flights', { encodedContent: dataUri })
    .then(res => {
      this.requestServerData();
      return res;
    });
};

DataService.prototype.applyGroupsResponse = function(serverResponse) {
  if (!serverResponse) {
    return serverResponse;
  }

  let isModified = false;

  if (serverResponse.group && !Array.isArray(serverResponse.groups)) {
    this.store.groups = this.store.groups || {};
    const current = this.store.groups[serverResponse.group.id] || {};
    this.store.groups[serverResponse.group.id] = Object.assign({}, current, serverResponse.group);
    isModified = true;
  }

  if (Array.isArray(serverResponse.groups)) {
    this.store.groups = {};
    serverResponse.groups.forEach(group => {
      this.store.groups[group.id] = group;
    });
    isModified = true;
  }

  if (Array.isArray(serverResponse.pendingInvitations)) {
    this.store.groupInvitations = {};
    serverResponse.pendingInvitations.forEach(invitation => {
      this.store.groupInvitations[invitation.id] = invitation;
    });
    isModified = true;
  }

  if (serverResponse.deletedGroupId && this.store.groups) {
    delete this.store.groups[serverResponse.deletedGroupId];
    isModified = true;
  }

  if (isModified) {
    this.emit();
  }
  return serverResponse;
};

DataService.prototype.fetchGroups = function() {
  return ajaxService
    .get('/api/groups/list')
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.fetchSharedFlights = function(params = {}) {
  const queryParams = { scope: params.scope };
  if (params.groupId !== undefined && params.groupId !== null && params.groupId !== '') {
    queryParams.groupId = params.groupId;
  }
  if (params.pilotId !== undefined && params.pilotId !== null && params.pilotId !== '') {
    queryParams.pilotId = params.pilotId;
  }
  return ajaxService
    .get('/api/shared/flights', queryParams)
    .then(serverResponse => {
      if (serverResponse && Array.isArray(serverResponse.flights)) {
        this.store.sharedFlights = this.store.sharedFlights || {};
        serverResponse.flights.forEach(flight => {
          if (!flight || flight.id === undefined || flight.id === null) {
            return;
          }
          const existing = this.store.sharedFlights[flight.id] || {};
          this.store.sharedFlights[flight.id] = Object.assign({}, existing, flight);
        });
        this.emit();
      }
      return serverResponse;
    });
};

DataService.prototype.fetchGroupDetail = function(groupId) {
  return ajaxService
    .get('/api/groups/detail', { groupId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.createGroup = function(name, description) {
  return ajaxService
    .post('/api/groups/create', { name, description })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.updateGroup = function(groupId, name, description) {
  return ajaxService
    .post('/api/groups/update', { groupId, name, description })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.deleteGroup = function(groupId) {
  return ajaxService
    .post('/api/groups/delete', { groupId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.inviteGroupMember = function(groupId, email) {
  return ajaxService
    .post('/api/groups/invite/email', { groupId, email })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.createGroupInviteLink = function(groupId, expiresInDays) {
  return ajaxService
    .post('/api/groups/invite/link/create', { groupId, expiresInDays })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.revokeGroupInvitation = function(invitationId) {
  return ajaxService
    .post('/api/groups/invite/revoke', { invitationId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.getGroupInvitationInfo = function(selector, verifier) {
  return ajaxService.get('/api/groups/invite/info', { selector, verifier });
};

DataService.prototype.acceptGroupInvitation = function(data) {
  return ajaxService
    .post('/api/groups/invite/accept', data)
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.declineGroupInvitation = function(invitationId) {
  return ajaxService
    .post('/api/groups/invite/decline', { invitationId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.removeGroupMember = function(groupId, pilotId) {
  return ajaxService
    .post('/api/groups/members/remove', { groupId, pilotId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.promoteGroupMember = function(groupId, pilotId) {
  return ajaxService
    .post('/api/groups/members/promote', { groupId, pilotId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.demoteGroupMember = function(groupId, pilotId) {
  return ajaxService
    .post('/api/groups/members/demote', { groupId, pilotId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.leaveGroup = function(groupId) {
  return ajaxService
    .post('/api/groups/leave', { groupId })
    .then(serverResponse => this.applyGroupsResponse(serverResponse));
};

DataService.prototype.getBuddies = function() {
  return ajaxService
    .get('/api/buddies/list')
    .then(serverResponse => {
      this.store.buddies = {};
      serverResponse.forEach(buddy => {
        this.store.buddies[buddy.id] = buddy;
      });
      this.emit();
      return serverResponse;
    });
};

DataService.prototype.inviteBuddy = function(email) {
  return ajaxService
    .post('/api/buddies/invite', { email: email })
    .then(serverResponse => {
      this.store.buddies = {};
      serverResponse.forEach(buddy => {
        this.store.buddies[buddy.id] = buddy;
      });
      this.emit();
      return serverResponse;
    });
};

DataService.prototype.respondToBuddy = function(buddyId, status) {
  return ajaxService
    .post('/api/buddies/respond', { buddyId: buddyId, status: status })
    .then(serverResponse => {
      this.store.buddies = {};
      serverResponse.forEach(buddy => {
        this.store.buddies[buddy.id] = buddy;
      });
      this.emit();
      return serverResponse;
    });
};

DataService.prototype.removeBuddy = function(buddyId) {
  return ajaxService
    .post('/api/buddies/remove', { buddyId: buddyId })
    .then(serverResponse => {
      this.store.buddies = {};
      serverResponse.forEach(buddy => {
        this.store.buddies[buddy.id] = buddy;
      });
      this.emit();
      return serverResponse;
    });
};

/**
 * Gets timezone details from coordinates and timestamp. Currently, server uses Google Maps API.
 * @param {string} latLngString – Coordinates in "lat,lng" format.
 * @param {number} timestampInSec
 * @return {Promise.<{status: string, timeZoneId: string}>}
 */
DataService.prototype.getTimezone = function(latLngString, timestampInSec) {
  return ajaxService.get('/api/timezone', {
    latLngString,
    timestampInSec
  });
};

/**
 * Get nearest site details from coordinates. Currently, server uses paragliding.earth API.
 * @param {number} lat
 * @param {number} lng
 * @param {number} dist
 * @return {Promise.<{status: string, site: Object}>}
 */
DataService.prototype.getSiteProposal = function(lat, lng, dist, distUnit) {
  return ajaxService.get('/api/site-proposal', {
    lat,
    lng,
    dist,
    distUnit
  }, false, 30000);
};

/**
  * Get location details from coordinates. Currently, server uses google API.
  * @param {string} latLngString – Coordinates in "lat,lng" format.
  * @return {Promise.<{status: string, location: Object}>}
  */
 DataService.prototype.getLocation = function(latLngString) {
   return ajaxService.get('/api/location', {
     latLngString
   });
 };

/**
 * Once new user signed up we don't query the DB for his data (because he has none)
 * instead we just mimic empty store at front-end
 * store is null by default so models can distinguish between empty store and 'store is waiting for server response''
 */
DataService.prototype.initializeStore = function() {
  Object
    .keys(this.store)
    .forEach(key => {
      if (key !== 'pilot' && this.store[key] === null) {
        this.store[key] = {};
      }
    });
};


/**
 * Once user logged out we clear all his data from the front-end store
 */
DataService.prototype.clearStore = function() {
  Object.keys(this.store).forEach(key => {
    this.store[key] = null;
  });
  this.storeRevision += 1;
  this.lastModified = null;
  this.loadingError = null;
  this.pendingFlightDetailFetches = new Set();
  this.xcScoreCache = {};
  this.pendingXcFetches = {};
  uiStateService.reset();
};


/**
 * Populates store with new data we got from the server
 * @param {Object} serverResponse
 */
DataService.prototype.populateStore = function(serverResponse) {
  let isStoreModified = !!this.loadingError; // if store went from error to no-error, then it changed

  // If we got a valid response, there were no errors
  this.loadingError = null;

  // Suggestion pools have no record ids, so keep them outside addItems.
  if (serverResponse.tagSuggestions) {
    this.store.tagSuggestions = serverResponse.tagSuggestions;
  }

  // If we got new data, update front-end store
  if (this.lastModified === null ||
    this.lastModified < serverResponse.lastModified
  ) {
    this.lastModified = serverResponse.lastModified;
    this.initializeStore();

    Object.keys(serverResponse).forEach(key => {
      if (key === 'pilot') {
        this.addPilotInfo(serverResponse[key]);
        return;
      }

      if (key === 'buddies') {
        this.store.buddies = {};
        (serverResponse[key] || []).forEach(item => {
          this.store.buddies[item.id] = item;
        });
        return;
      }

      if (key === 'tagSuggestions') {
        return;
      }

      // if we have such data type update data
      if (this.store[key] !== undefined) {
        this.addItems(key, serverResponse[key]);
      }
    });

    isStoreModified = true;
  }

  if (isStoreModified) {
    this.emit();
  }
};


/**
 *
 * @param {Object} error
 * @param {boolean} [isRetry] - whether it was the second try to get server data
 */
DataService.prototype.setLoadingError = function(error, isRetry) {
  // If server returns the same error
  // don't emit StoreModified event, so view won't rerender the same error
  if (this.loadingError === null ||
    this.loadingError.type !== error.type
  ) {
    this.loadingError = error;
    this.emit();
  }

  // try to get data again
  if (!isRetry && error.type !== errorTypes.AUTHENTICATION_ERROR) {
    this.requestServerData(true);
  }
};


/**
 *
 * @param {Object} pilotInfo - pilot info object received from the server
 */
DataService.prototype.addPilotInfo = function(pilotInfo) {
  // If loading data the first time => create a store object
  // store is null by default so models can distinguish between empty store and 'store is waiting for server response''
  if (this.store.pilot === null) {
    this.store.pilot = {};
  }
  this.store.pilot = Object.assign(this.store.pilot, pilotInfo);
  uiStateService.setPilot(this.store.pilot);
};


/**
 * Add items which exist in server side but not in front-end
 * or delete items which were deleted in server side but not in front-end
 * @param {string} storeKey
 * @param {Object[]} newItems - received from the server
 */
DataService.prototype.addItems = function(storeKey, newItems) {
  newItems.forEach(item => {
    // If item is visible => update/add to the store object
    if (item.see) {
      this.store[storeKey][item.id] = item;
      // If item is deleted => remove it from data object
    } else if (this.store[storeKey][item.id]) {
      delete this.store[storeKey][item.id];
    }
  });
};


export default new DataService();
