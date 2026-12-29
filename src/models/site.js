import Altitude from '../utils/altitude';
import BaseModel from './base-model';
import dataService from '../services/data-service';
import Util from '../utils/util';
import { normalizeTags } from '../utils/tags';


let SiteModel = {
  keys: {
    single: 'site',
    plural: 'sites'
  },

  formValidationConfig: {
    name: {
      isRequired: true,
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 100,
        field: 'Site name'
      }
    },
    location: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 1000,
        field: 'Location'
      }
    },
    coordinates: {
      method: 'coordinates',
      rules: {
        minLatitude: -90,
        maxLatitude: 90,
        minLongitude: -180,
        maxLongitude: 180,
        defaultVal: null,
        field: 'Coordinates'
      }
    },
    launchAltitude: {
      method: 'number',
      rules: {
        min: 0,
        round: true,
        defaultVal: 0,
        field: 'Launch Altitude'
      }
    },
    launchType: {
      method: 'text',
      rules: {
        defaultVal: 'foot',
        field: 'Launch type'
      }
    },
    remarks: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 10000,
        field: 'Remarks'
      }
    },
    tags: {
      method: 'tags',
      rules: {
        field: 'Tags'
      }
    }
  },

  /**
   * Returns raw site list.
   * @return {Array}
   */
  getList() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return [];
    }
    return Object.values(storeContent);
  },

  /**
   * Prepare data to show to user
   * @returns {array|null|object} - array of sites
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getListOutput() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return storeContent;
    }

    const siteStats = dataService.getStoreContent('siteStats') || {};

    return Object.values(storeContent).map(site => {
      const latLng = Util.getLatLngObj(site.lat, site.lng);
      const stats = siteStats[site.id] || siteStats[String(site.id)] || {};
      return {
        id: site.id,
        name: site.name,
        location: site.location,
        launchAltitude: Altitude.getAltitudeInPilotUnits(site.launchAltitude),
        altitudeUnit: Altitude.getUserAltitudeUnit(),
        launchType: site.launchType,
        tags: normalizeTags(site.tags),
        latLng: latLng,
        coordinates: Util.coordinatesToString(latLng),
        pilotId: site.pilotId,
        pilotNames: normalizeTags(stats.pilotNames || []),
        startCountAll: stats.startCountAll || 0,
        startCountMy: stats.startCountMy || 0
      };
    });
  },

  /**
   * Prepare data to show to user
   * @param {number} siteId
   * @returns {object|null} - site
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getItemOutput(siteId) {
    const site = this.getStoreContent(siteId);
    if (!site || site.error) {
      return site;
    }

    // require FlightModel here so as to avoid circle requirements
    const FlightModel = require('./flight').default;
    const flightStats = FlightModel.getNumberOfFlightsAtSite(site.id);
    const latLng = Util.getLatLngObj(site.lat, site.lng);

    return {
      id: site.id,
      name: site.name,
      location: site.location,
      latLng: latLng,
      coordinates: Util.coordinatesToString(latLng),
      launchAltitude: Altitude.getAltitudeInPilotUnits(site.launchAltitude),
      altitudeUnit: Altitude.getUserAltitudeUnit(),
      launchType: site.launchType,
      flightNum: flightStats.total,
      flightNumThisYear: flightStats.thisYear,
      remarks: site.remarks,
      tags: normalizeTags(site.tags),
      pilotName: site.pilotName,
      pilotId: site.pilotId
    };
  },

  /**
   * Prepare data to show to user
   * @param {string} siteId
   * @returns {object|null} - site
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getEditOutput(siteId) {
    if (siteId === undefined) {
      return this.getNewItemOutput();
    }

    const site = this.getStoreContent(siteId);
    if (!site || site.error) {
      return site;
    }

    // If launchAltitude is 0 show empty string to user
    // So user won't need to erase 0 before entering altitude
    const launchAltitude = site.launchAltitude ? Altitude.getAltitudeInPilotUnits(site.launchAltitude) : '';

    return {
      id: site.id,
      name: site.name,
      location: site.location,
      coordinates: Util.coordinatesToString(Util.getLatLngObj(site.lat, site.lng)),
      launchAltitude: launchAltitude.toString(),
      altitudeUnit: Altitude.getUserAltitudeUnit(),
      launchType: site.launchType,
      remarks: site.remarks,
      tags: normalizeTags(site.tags),
      pilotId: site.pilotId
    };
  },

  /**
   * Prepare data to show to user
   * @returns {object|null} - site
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getNewItemOutput() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return storeContent;
    }

    return {
      name: '',
      location: '',
      coordinates: '',
      launchAltitude: '',
      altitudeUnit: Altitude.getUserAltitudeUnit(),
      launchType: 'foot',
      remarks: '',
      tags: []
    };
  },

  /**
   * Fills empty fields with their defaults
   * takes only fields that should be send to the server
   * modifies some values how they should be stored in DB
   * @param {object} newSite
   * @returns {object} - site ready to send to the server
   */
  getDataForServer(newSite) {
    // Set default values to empty fields
    newSite = this.setDefaultValues(newSite);

    // Create a site only with fields which will be send to the server
    const site = {
      id: newSite.id,
      name: newSite.name,
      location: newSite.location,
      launchType: newSite.launchType,
      remarks: newSite.remarks,
      tags: normalizeTags(newSite.tags)
    };

    const latLng = newSite.coordinates ? Util.stringToCoordinates(newSite.coordinates) : { lat: null, lng: null };
    site.lat = latLng.lat;
    site.lng = latLng.lng;

    const currentAltitude = (newSite.id !== undefined) ? this.getStoreContent(newSite.id).launchAltitude : 0;
    const nextAltitude = parseInt(newSite.launchAltitude);
    const nextAltitudeUnit = newSite.altitudeUnit;
    site.launchAltitude = Altitude.getAltitudeInMeters(nextAltitude, currentAltitude, nextAltitudeUnit);

    return site;
  },

  /**
   * @param {number} siteId - assumption: site id exists
   * @returns {string|null} - site's name or null if no site with given id
   */
  getSiteName(siteId) {
    const getStoreContent = this.getStoreContent(siteId);
    return !getStoreContent.error ? getStoreContent.name : null;
  },

  /**
   * @param {number|null} siteId - assumption: site id exists
   * @returns {string} - site launch type or 'foot' if not specified
   */
  getLaunchType(siteId) {
    if (!siteId) {
      return 'foot';
    }

    const site = this.getStoreContent(siteId);
    return (!site || site.error) ? 'foot' : site.launchType;
  },

  /**
   * @param {number|null} siteId - assumption: site id exists
   * @returns {{lat: number, lng: number}|null} - coordinates object or null if siteId or coordinates are not specified
   */
  getLatLng(siteId) {
    if (!siteId) {
      return null;
    }

    const site = this.getStoreContent(siteId);
    return Util.getLatLngObj(site.lat, site.lng);
  },

  /**
   * @param {number} siteId - assumption: site id exists
   * @returns {number} - site launch altitude in pilot units
   */
  getLaunchAltitude(siteId) {
    return Altitude.getAltitudeInPilotUnits(this.getStoreContent(siteId).launchAltitude);
  },

  /**
   * @returns {number|null} - id of last created site or null if no sites yet
   */
  getLastAddedId() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error || !Object.keys(storeContent).length) {
      return null;
    }

    const lastAddedSite = Object.values(storeContent).reduce((lastAdded, site) => {
      return lastAdded.createdAt > site.createdAt ? lastAdded : site;
    });
    return lastAddedSite.id;
  },

  /**
   * This presentation is required for dropdown options
   * @returns {Array} - array of objects where value is site id, text is site name
   */
  getSiteValueTextList() {
    return Object.values(this.getStoreContent() || {}).map(Util.valueTextPairs('id', 'name'));
  }
};


SiteModel = Object.assign({}, BaseModel, SiteModel);
export default SiteModel;
