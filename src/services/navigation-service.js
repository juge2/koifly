import browserHistory from './browser-history';
import FlightDraftService from './flight-draft-service';


const RETURN_PATH_KEY = 'koifly-return-path';

const navigationService = {
  goBack() {
    browserHistory.goBack();
  },

  goToFlightLog() {
    browserHistory.push('/flights');
  },

  goToHomePage() {
    // need to request marketing page from the server
    window.location.href = '/';
  },

  goToLogin() {
    browserHistory.push('/login');
  },

  goToOneTimeLogin() {
    browserHistory.push('/one-time-login');
  },

  goToResetPassword() {
    browserHistory.push('/reset-password');
  },

  goToSignup() {
    browserHistory.push('/signup');
  },

  goToPilotView() {
    browserHistory.push('/pilot');
  },

  goToPilotEdit() {
    browserHistory.push('/pilot/edit');
  },

  goToPilotChangePassword() {
    browserHistory.push('/pilot/edit/change-password');
  },

  goToFlightsUpload() {
    browserHistory.push('/pilot/edit/flights-upload');
  },

  goToListView(modelKeyPlural) {
    browserHistory.push(`/${encodeURIComponent(modelKeyPlural)}`);
  },

  goToItemView(modelKeySingle, itemId) {
    browserHistory.push(`/${encodeURIComponent(modelKeySingle)}/${encodeURIComponent(itemId)}`);
  },

  goToEditView(modelKeySingle, itemId) {
    browserHistory.push(`/${encodeURIComponent(modelKeySingle)}/${encodeURIComponent(itemId)}/edit`);
  },

  goToFlightIgcEditView(itemId) {
    browserHistory.push(`/flight/${encodeURIComponent(itemId)}/igc/edit`);
  },

  goToNewItemView(modelKeySingle) {
    if (modelKeySingle === 'flight') {
      FlightDraftService.clear();
    }
    browserHistory.push(`/${encodeURIComponent(modelKeySingle)}/0/edit`);
  },

  goToSiteListView() {
    browserHistory.push('/sites');
  },

  goToSiteView(siteId) {
    browserHistory.push(`/site/${encodeURIComponent(siteId)}`);
  },

  goToSiteMapView() {
    browserHistory.push('/sites/map');
  },

  goToGliderListView() {
    browserHistory.push('/gliders');
  },

  goToStatsView() {
    browserHistory.push('/stats');
  },

  goToGroupView(groupId) {
    browserHistory.push(`/group/${encodeURIComponent(groupId)}`);
  },

  goToGroupInvite(selector, verifier, isSignup) {
    const path = `/groups/invite/${encodeURIComponent(selector)}/${encodeURIComponent(verifier)}`;
    browserHistory.push(isSignup ? `${path}?signup=1` : path);
  },

  setReturnPath(path) {
    try {
      window.sessionStorage.setItem(RETURN_PATH_KEY, path);
    } catch (e) { /* ignore */ }
  },

  consumeReturnPath() {
    try {
      const path = window.sessionStorage.getItem(RETURN_PATH_KEY);
      window.sessionStorage.removeItem(RETURN_PATH_KEY);
      return path || null;
    } catch (e) {
      return null;
    }
  },

  goToAfterAuth(fallbackPath) {
    const returnPath = this.consumeReturnPath();
    browserHistory.push(returnPath || fallbackPath);
  }
};


export default navigationService;
