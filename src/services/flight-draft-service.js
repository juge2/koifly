const MAX_AGE_MS = 24 * 60 * 60 * 1000;

let draft = null;


/**
 * Session-only storage for an unsaved new flight. It keeps the IGC and typed
 * values while the pilot goes to create a site and comes back.
 */
const FlightDraftService = {
  /**
   * @param {object} data
   * @param {number} data.pilotId
   * @param {object} data.item - flight form values, including igc
   * @param {string|null} data.takeoffCoords
   * @param {boolean} data.showNewSiteNotice
   * @param {Array<object>} [data.stagedMedia]
   */
  save({ pilotId, item, takeoffCoords, showNewSiteNotice, stagedMedia }) {
    draft = {
      pilotId,
      item: Object.assign({}, item),
      takeoffCoords,
      showNewSiteNotice,
      stagedMedia: Array.isArray(stagedMedia) ? stagedMedia.slice() : [],
      updatedAt: Date.now()
    };
  },

  /**
   * @param {number} [pilotId]
   * @returns {object|null}
   */
  get(pilotId) {
    if (!draft) {
      return null;
    }

    if (Date.now() - draft.updatedAt > MAX_AGE_MS) {
      draft = null;
      return null;
    }

    if (pilotId && draft.pilotId && draft.pilotId !== pilotId) {
      return null;
    }

    return draft;
  },

  /**
   * Selects the site created from the flight flow.
   * @param {number|string|null} siteId
   */
  updateSite(siteId) {
    if (!draft || siteId === null || siteId === undefined) {
      return;
    }

    draft.item = Object.assign({}, draft.item, { siteId: siteId.toString() });
    draft.showNewSiteNotice = false;
    draft.updatedAt = Date.now();
  },

  clear() {
    draft = null;
  }
};


export default FlightDraftService;
