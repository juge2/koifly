/* eslint-disable no-use-before-define */
/* since I define helpers functions which are not invoked in this file  */
import db from '../../orm/sequelize-db';
import { ensureTerrainProfile } from '../helpers/terrain-profile';
import { invalidateTagSuggestions } from '../helpers/tag-suggestions';
import errorTypes from '../../errors/error-types';
import getAllData from '../helpers/get-all-data';
import { deleteMediaFiles, deleteMediaForFlight } from '../helpers/media-access';
import {
  getFlightGroupIds,
  normalizeFlightVisibility,
  normalizeGroupIds,
  replaceFlightGroups,
  validateGroupMemberships
} from '../helpers/flight-sharing';
import getFlightMetrics from '../helpers/get-flight-metrics';
import { canDeleteSite, canEditSite } from '../helpers/site-access';
import KoiflyError from '../../errors/error';
import normalizeError from '../../errors/normalize-error';
import { normalizeLastModified, parseLastModifiedQuery } from '../helpers/last-modified';
import recalculatePilotMetrics from '../helpers/recalculate-pilot-metrics';
import {
  clearSiteFlightsXcMetrics,
  scheduleSiteFlightsRecalculation
} from '../helpers/recalculate-site-flights';
import { scheduleFlightXcScoring } from '../helpers/xc-scoring-queue';
import Sequelize from 'sequelize';
import Flight from '../../orm/models/flights';
import Glider from '../../orm/models/gliders';
import GliderInspection from '../../orm/models/glider-inspections';
import Pilot from '../../orm/models/pilots';
import Site from '../../orm/models/sites';
import { normalizeTags, validateTags } from '../../utils/tags';
import { serializeNotes, validateNotes } from '../../utils/flight-notes';

/**
 * Saves data in case of POST request
 * Replies with all user's data or error if the latest occurred
 * @param {Object} request
 */
function queryHandler(request) {
  return Pilot
    .findByPk(request.auth.credentials.userId)
    .then(pilot => {
      if (request.method === 'get') {
        // Get all data from the DB since lastModified. Malformed values fall
        // back to a full reload.
        const lastModified = parseLastModifiedQuery(request.query.lastModified);
        return getAllData(pilot, lastModified);
      }

      if (request.method === 'post') {
        const requestPayload = request.payload;

        // Check that user are trying to change his/her own data
        if (requestPayload.pilotId !== pilot.id) {
          throw new KoiflyError(errorTypes.USER_MISMATCH);
        }

        // If data type is not specified throw error
        if (!['flight', 'site', 'glider', 'gliderInspection', 'pilot'].includes(requestPayload.dataType)) {
          throw new KoiflyError(errorTypes.BAD_REQUEST);
        }

        // If data is not an Object throw error
        if (!(requestPayload.data instanceof Object)) {
          throw new KoiflyError(errorTypes.BAD_REQUEST);
        }

        let savedRecord = null;
        return saveData(requestPayload.dataType, requestPayload.data, pilot)
          .catch(error => {
            // If it's any other error but KoiflyError will replace it with KoiflyError with given type
            throw normalizeError(error, errorTypes.DB_WRITE_ERROR);
          })
          .then(record => {
            savedRecord = record;
            // Saved tags or the tag scope may have changed the shared pools.
            invalidateTagSuggestions();
            // Get all data from the DB since lastModified
            return getAllData(pilot, normalizeLastModified(requestPayload.lastModified));
          })
          .then(result => {
            if (savedRecord && savedRecord.id) {
              result.savedId = savedRecord.id;
            }
            return result;
          });
      }
    })
    .catch(error => {
      return { error: normalizeError(error) };
    });
}


/**
 * @param {string} dataType
 * @param {object} data
 * @param {object} pilot - sequelize instance
 * @returns {Promise} - whether the saving was successful
 */
function saveData(dataType, data, pilot) {
  const pilotId = pilot.id;
  switch (dataType) {
    case 'flight':
      return saveFlight(data, pilot);
    case 'site':
      return saveSite(data, pilotId);
    case 'glider':
      return saveGlider(data, pilotId);
    case 'gliderInspection':
      return saveGliderInspection(data, pilotId);
    case 'pilot':
      return savePilotInfo(data, pilot);
  }
}


/**
 * Validates and normalizes tags for saved records.
 * @param {*} value
 * @returns {Array<string>}
 */
function normalizeValidatedTags(value) {
  const tagsError = validateTags(value);
  if (tagsError) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, tagsError);
  }
  return normalizeTags(value);
}


/**
 * Clears IGC-derived metrics when the track is removed.
 * @param {object} data - flight fields, modified in place
 */
function clearDerivedFlightMetrics(data) {
  data.groundDistance = null;
  data.averageGroundSpeed = null;
  data.altitudeGain = null;
  data.towClimb = null;
  data.towTime = null;
  data.circleCount = null;
  data.leftCircleCount = null;
  data.rightCircleCount = null;
  data.flatCircleCount = null;
  data.thermalCircleCount = null;
  data.downCircleCount = null;
  data.spiralCircleCount = null;
  data.thermalEventCount = null;
  data.thermalGainAvg = null;
  data.thermalGainMax = null;
  clearXcMetrics(data);
  data.terrainProfile = null;
  data.altitudeAboveGround = null;
}


/**
 * Puts XC columns back into the "not calculated yet" state.
 * @param {object} data - flight fields, modified in place
 */
function clearXcMetrics(data) {
  data.xcDistance = null;
  data.xcCategory = null;
  data.xcScoreXcontest = null;
  data.xcScoreDhvxc = null;
  data.xcScoreOlcphg = null;
  data.xcScoreFfvl = null;
  data.xcResults = null;
}


/**
 * @param {object} data
 * @param {object} pilot - sequelize pilot instance
 * @returns {Promise.<flight>} - sequelize flight instance
 */
function saveFlight(data, pilot) {
  // if new data have property see and it's false
  if (data.see === false) {
    let mediaRecords = [];
    return db.transaction(t => (
      upsertFlight({ id: data.id, see: false }, pilot.id, { transaction: t })
        .then(flight => deleteMediaForFlight(flight.id, { transaction: t })
          .then(records => {
            mediaRecords = records;
            return flight;
          }))
        .then(flight => replaceFlightGroups(flight.id, [], { transaction: t })
          .then(() => flight))
    )).then(flight => {
      deleteMediaFiles(mediaRecords).catch(() => {});
      return flight;
    });
  }

  let notes;
  if (data.notes !== undefined) {
    const notesError = validateNotes(data.notes);
    if (notesError) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'In-flight notes are invalid', {
        notes: notesError
      });
    }
    notes = serializeNotes(data.notes);
  }

  const hasIgcField = data.igc !== undefined;
  const hasVisibilityField = data.visibility !== undefined;
  const requestedVisibility = hasVisibilityField
    ? normalizeFlightVisibility(data.visibility)
    : undefined;
  const hasGroupIdsField = data.groupIds !== undefined;
  const requestedGroupIds = hasGroupIdsField
    ? normalizeGroupIds(data.groupIds)
    : undefined;

  // Make sure that we updating the information that user is allowed to update
  data = {
    id: data.id,
    time: data.time,
    date: data.date,
    siteId: data.siteId,
    altitude: data.altitude,
    maxAltitude: data.maxAltitude,
    minAltitude: data.minAltitude,
    airtime: data.airtime,
    gliderId: data.gliderId,
    remarks: data.remarks,
    notes,
    // Undefined tags mean a partial save (e.g. notes only); keep existing tags.
    tags: data.tags === undefined ? undefined : normalizeValidatedTags(data.tags),
    visibility: hasVisibilityField ? requestedVisibility : undefined,
    igc: data.igc,
    igcFileName: data.igcFileName
  };

  return findFlightForUpdate(data, pilot.id)
    .then(existingFlight => {
      const isNew = !existingFlight;
      const previousIgc = existingFlight ? existingFlight.igc : null;
      const nextIgc = hasIgcField ? data.igc : previousIgc;
      const igcChanged = hasIgcField && data.igc !== previousIgc;
      const previousSiteId = existingFlight ? existingFlight.siteId : null;
      const nextSiteId = data.siteId !== undefined ? data.siteId : previousSiteId;
      const hasSharingFields = hasVisibilityField || hasGroupIdsField;

      return prepareFlightSharing({
        isNew,
        existingFlight,
        pilotId: pilot.id,
        hasVisibilityField,
        requestedVisibility,
        hasGroupIdsField,
        requestedGroupIds
      }).then(sharingPlan => (
        getSiteLaunchTypePair(previousSiteId, nextSiteId)
          .then(([previousLaunchType, nextLaunchType]) => {
            const launchTypeChanged = Boolean(existingFlight && previousLaunchType !== nextLaunchType);

            if (hasIgcField && data.igc === null) {
              clearDerivedFlightMetrics(data);
            } else {
              if (igcChanged) {
                // A changed track invalidates cached terrain and XC results.
                data.terrainProfile = null;
                data.altitudeAboveGround = null;
                clearXcMetrics(data);
              } else if (launchTypeChanged) {
                clearXcMetrics(data);
              }

              if (typeof nextIgc === 'string' && nextIgc &&
                (isNew || igcChanged || launchTypeChanged)
              ) {
                try {
                  Object.assign(data, getFlightMetrics(nextIgc, {
                    altitudeUnit: pilot.altitudeUnit,
                    launchType: nextLaunchType,
                    excludeTowClimb: pilot.excludeTowClimb
                  }));
                } catch (error) {
                  // Keep existing metrics if the IGC file can't be parsed.
                }
              }
            }

            const shouldScheduleScoring = typeof nextIgc === 'string' && Boolean(nextIgc) && (
              isNew ||
              igcChanged ||
              launchTypeChanged ||
              !(existingFlight && existingFlight.xcResults)
            );

            const shouldUpdateGroups = isNew
              ? sharingPlan.groupIds.length > 0
              : sharingPlan.shouldReplaceGroups;
            const needsTransaction = hasSharingFields &&
              (Boolean(existingFlight) || sharingPlan.groupIds.length > 0);
            const saveFlightAndSharing = options => (
              saveFlightRecord(data, existingFlight, pilot.id, options)
                .then(flight => {
                  if (!shouldUpdateGroups) {
                    return flight;
                  }
                  return replaceFlightGroups(
                    flight.id,
                    sharingPlan.groupIds,
                    options
                  ).then(() => flight);
                })
            );

            const savePromise = needsTransaction
              ? db.transaction(t => saveFlightAndSharing({ transaction: t }))
              : saveFlightAndSharing({});

            return savePromise
              .then(flight => {
                if (hasSharingFields && flight && flight.visibility === undefined) {
                  flight.visibility = sharingPlan.visibility;
                }
                // Terrain profiles need external elevation lookups, so don't make
                // the save wait for them. Compute in the background.
                ensureTerrainProfile(flight).catch(() => {});

                if (shouldScheduleScoring) {
                  scheduleFlightXcScoring({
                    flightId: flight.id,
                    pilotId: flight.pilotId || pilot.id,
                    igc: nextIgc,
                    launchType: nextLaunchType
                  });
                }

                return flight;
              });
          })
      ));
    });
}


/**
 * Resolves the final visibility and group links for a flight save.
 * Partial saves that do not touch sharing leave existing links untouched.
 * @param {object} params
 * @returns {Promise.<{visibility: string, groupIds: Array<number>, shouldReplaceGroups: boolean}>}
 */
async function prepareFlightSharing({
  isNew,
  existingFlight,
  pilotId,
  hasVisibilityField,
  requestedVisibility,
  hasGroupIdsField,
  requestedGroupIds
}) {
  if (!isNew && !hasVisibilityField && !hasGroupIdsField) {
    return {
      visibility: existingFlight.visibility || 'me',
      groupIds: [],
      shouldReplaceGroups: false
    };
  }

  const currentVisibility = existingFlight
    ? normalizeFlightVisibility(existingFlight.visibility)
    : 'me';
  const visibility = hasVisibilityField ? requestedVisibility : currentVisibility;

  if (visibility !== 'groups') {
    return {
      visibility,
      groupIds: [],
      shouldReplaceGroups: isNew || hasVisibilityField || hasGroupIdsField
    };
  }

  let groupIds;
  if (hasGroupIdsField) {
    groupIds = requestedGroupIds;
  } else if (existingFlight && existingFlight.id) {
    groupIds = await getFlightGroupIds(existingFlight.id);
  } else {
    groupIds = [];
  }

  await validateGroupMemberships(pilotId, groupIds);

  return {
    visibility,
    groupIds,
    shouldReplaceGroups: isNew || hasGroupIdsField
  };
}


/**
 * @param {object} data
 * @param {number} pilotId
 * @returns {Promise.<flight|null>}
 */
function findFlightForUpdate(data, pilotId) {
  if (!data.id) {
    return Promise.resolve(null);
  }

  return Flight
    .findOne({ where: { id: data.id, pilotId: pilotId } })
    .then(flight => {
      if (!flight || flight.id.toString() !== data.id.toString()) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }
      return flight;
    });
}


/**
 * @param {object} data - flight fields
 * @param {object|null} existingFlight
 * @param {number} pilotId
 * @returns {Promise.<flight>} - sequelize flight instance
 */
function saveFlightRecord(data, existingFlight, pilotId, options = {}) {
  if (existingFlight) {
    return options.transaction
      ? existingFlight.update(data, { transaction: options.transaction })
      : existingFlight.update(data);
  }

  data.pilotId = pilotId;
  return options.transaction
    ? Flight.create(data, { transaction: options.transaction })
    : Flight.create(data);
}


/**
 * @param {object} data - flight fields
 * @param {number} pilotId
 * @returns {Promise.<flight>} - sequelize flight instance
 */
function upsertFlight(data, pilotId, options = {}) {
  if (!data.id) {
    data.pilotId = pilotId;
    return Flight.create(data, options);
  }

  return Flight
    .findOne({
      where: { id: data.id, pilotId: pilotId },
      transaction: options.transaction
    })
    .then(flight => {
      if (!flight || flight.id.toString() !== data.id.toString()) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }

      // A changed track invalidates the cached terrain profile.
      if (data.igc !== undefined && data.igc !== flight.igc) {
        data.terrainProfile = null;
        data.altitudeAboveGround = null;
      }

      return flight.update(data, options);
    });
}


/**
 * @param {number|null} siteId
 * @returns {Promise<string>} - site launch type or 'foot' if unknown
 */
function getSiteLaunchType(siteId) {
  if (!siteId) {
    return Promise.resolve('foot');
  }

  return Site
    .findByPk(siteId, { attributes: [ 'launchType' ] })
    .then(site => (site && site.launchType) ? site.launchType : 'foot');
}


/**
 * @param {number|null} previousSiteId
 * @param {number|null} nextSiteId
 * @returns {Promise<Array<string>>} - previous and next launch types
 */
function getSiteLaunchTypePair(previousSiteId, nextSiteId) {
  if (String(previousSiteId || '') === String(nextSiteId || '')) {
    return getSiteLaunchType(nextSiteId).then(launchType => [launchType, launchType]);
  }
  return Promise.all([
    getSiteLaunchType(previousSiteId),
    getSiteLaunchType(nextSiteId)
  ]);
}


/**
 * @param {object} data
 * @param {number} pilotId
 * @returns {Promise} - sequelize site instance
 */
function saveSite(data, pilotId) {
  const isDelete = data.see === false;
  const visibility = data.visibility;

  // if new data have property see and it's falsy
  if (isDelete) {
    data = {
      id: data.id,
      see: false
    };
    // Make sure that we updating the information that user is allowed to update
  } else {
    data = {
      id: data.id,
      name: data.name,
      location: data.location,
      launchAltitude: data.launchAltitude,
      lat: data.lat,
      lng: data.lng,
      remarks: data.remarks,
      tags: normalizeValidatedTags(data.tags),
      launchType: data.launchType
    };
    if (visibility !== undefined) {
      data.visibility = visibility;
    }
  }

  if (!data.id) {
    data.pilotId = pilotId;
    return Site.create(data);
  }

  // Start transaction
  // in order to delete site with all its references in flight records
  return db.transaction(t => {
    return Site
      .findOne({ where: { id: data.id, see: true }, transaction: t })
      .then(site => {
        if (!site || site.id.toString() !== data.id.toString()) {
          throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
        }

        const isAllowed = isDelete
          ? canDeleteSite(site, pilotId)
          : canEditSite(site, pilotId);

        if (!isAllowed) {
          throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
        }

        const previousLaunchType = site.launchType;

        return site
          .update(data, { transaction: t })
          .then(updatedSite => {
            const launchTypeChanged = !isDelete &&
              updatedSite.launchType !== previousLaunchType;

            if (!launchTypeChanged) {
              return { site: updatedSite, launchTypeChanged: false };
            }

            return clearSiteFlightsXcMetrics(updatedSite.id, { transaction: t })
              .then(() => ({ site: updatedSite, launchTypeChanged: true }));
          });
      })
      .then(result => {
        const site = result.site;
        if (!site.see) {
          return Flight.update(
            { siteId: null },
            { where: { siteId: site.id }, transaction: t }
          )
            .then(() => result);
        }
        return result;
      });
  })
    .then(result => {
      if (result && result.launchTypeChanged) {
        scheduleSiteFlightsRecalculation(result.site.id);
      }
      return result ? result.site : null;
    });
}


/**
 * @param {object} data
 * @param {number} pilotId
 * @returns {Promise.<glider>} - sequelize glider instance
 */
function saveGlider(data, pilotId) {
  // if new data have property see and it's false
  if (data.see === false) {
    data = {
      id: data.id,
      see: false
    };
    // Make sure that we updating the information that user is allowed to update
  } else {
    data = {
      id: data.id,
      name: data.name,
      initialFlightNum: data.initialFlightNum,
      initialAirtime: data.initialAirtime,
      inspectionIntervalMonths: data.inspectionIntervalMonths,
      inspectionIntervalHours: data.inspectionIntervalHours,
      size: data.size,
      enClass: data.enClass,
      gliderType: data.gliderType,
      manufacturer: data.manufacturer,
      buyDate: data.buyDate,
      manufactureDate: data.manufactureDate,
      serialNumber: data.serialNumber,
      remarks: data.remarks,
      tags: normalizeValidatedTags(data.tags)
    };
  }

  if (!data.id) {
    data.pilotId = pilotId;
    return Glider.create(data);
  }

  // Start transaction
  // in order to delete glider with all its references in flight records
  return db.transaction(t => {
    return Glider
      .findOne({ where: { id: data.id, pilotId: pilotId }, transaction: t })
      .then(glider => {
        if (!glider || glider.id.toString() !== data.id.toString()) {
          throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
        }

        return glider.update(data, { transaction: t });
      })
      .then(glider => {
        if (!glider.see) {
          return Flight.update(
            { gliderId: null },
            { where: { gliderId: glider.id }, transaction: t }
          );
        }
      });
  });
}


/**
 * Updates a glider's timestamp so incremental client loads include it.
 * @param {object} glider - sequelize glider instance
 * @returns {Promise}
 */
function touchGlider(glider) {
  // Sequelize ignores an explicit updatedAt value, so write an existing field
  // to force the timestamp to change.
  return Glider.update(
    { name: glider.name },
    { where: { id: glider.id }, validate: false }
  );
}


/**
 * Sums glider airtime recorded up to an inspection date.
 * @param {object} glider - sequelize glider instance
 * @param {string} date - inspection date in yyyy-mm-dd format
 * @param {number} pilotId - glider owner id
 * @returns {Promise.<number>} - airtime in minutes
 */
function getAirtimeAtInspection(glider, date, pilotId) {
  return Flight
    .sum('airtime', {
      where: {
        gliderId: glider.id,
        pilotId: pilotId,
        see: true,
        date: { [Sequelize.Op.lte]: date }
      }
    })
    .then(airtimeSum => glider.initialAirtime + (airtimeSum || 0));
}


/**
 * Creates, updates or deletes a glider inspection record.
 * Only the glider owner can modify inspections.
 * @param {object} data
 * @param {number} pilotId
 * @returns {Promise.<gliderInspection>} - sequelize inspection instance
 */
function saveGliderInspection(data, pilotId) {
  if (!data.gliderId) {
    throw new KoiflyError(errorTypes.BAD_REQUEST);
  }

  return Glider
    .findOne({ where: { id: data.gliderId, pilotId: pilotId, see: true } })
    .then(glider => {
      if (!glider) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }

      if (data.see === false) {
        return GliderInspection
          .findOne({ where: { id: data.id, gliderId: glider.id, see: true } })
          .then(inspection => {
            if (!inspection) {
              throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
            }
            return inspection
              .update({ see: false })
              .then(() => touchGlider(glider))
              .then(() => inspection);
          });
      }

      if (data.id) {
        return GliderInspection
          .findOne({ where: { id: data.id, gliderId: glider.id, see: true } })
          .then(inspection => {
            if (!inspection) {
              throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
            }
            return getAirtimeAtInspection(glider, data.date, pilotId)
              .then(airtimeAtInspection => {
                return inspection.update({
                  date: data.date,
                  company: data.company || '',
                  notes: data.notes || '',
                  airtimeAtInspection
                });
              })
              .then(() => touchGlider(glider))
              .then(() => inspection);
          });
      }

      return getAirtimeAtInspection(glider, data.date, pilotId)
        .then(airtimeAtInspection => {
          return GliderInspection.create({
            gliderId: glider.id,
            date: data.date,
            company: data.company || '',
            notes: data.notes || '',
            airtimeAtInspection
          });
        })
        .then(inspection => touchGlider(glider).then(() => inspection));
    });
}


/**
 * @param {object} data - field names and new values to be updated
 * @param {object} pilot - sequelize DB instance to update
 * @returns {Promise.<pilot>} - pilot is sequelize DB instance
 */
function savePilotInfo(data, pilot) {
  const previousExcludeTowClimb = !!pilot.excludeTowClimb;
  const excludeTowClimb = (data.excludeTowClimb === undefined)
    ? previousExcludeTowClimb
    : (data.excludeTowClimb === true || data.excludeTowClimb === 'true');

  const previousMetricIconStyle = pilot.metricIconStyle || 'colored';
  const metricIconStyle = (data.metricIconStyle === 'colored' || data.metricIconStyle === 'monochrome')
    ? data.metricIconStyle
    : previousMetricIconStyle;

  const previousMapProvider = pilot.mapProvider || 'google';
  const mapProvider = (data.mapProvider === 'google' || data.mapProvider === 'osm' || data.mapProvider === 'cesium')
    ? data.mapProvider
    : previousMapProvider;

  const previousTagScope = pilot.tagScope || 'global';
  const tagScope = (data.tagScope === 'global' || data.tagScope === 'personal')
    ? data.tagScope
    : previousTagScope;

  // Make sure that we updating the information that user is allowed to update
  data = {
    userName: data.userName,
    initialFlightNum: data.initialFlightNum,
    initialAirtime: data.initialAirtime,
    altitudeUnit: data.altitudeUnit,
    distanceUnit: data.distanceUnit,
    excludeTowClimb,
    metricIconStyle,
    mapProvider,
    tagScope
  };

  return pilot
    .update(data)
    .then(updatedPilot => {
      if (excludeTowClimb === previousExcludeTowClimb) {
        return updatedPilot;
      }

      return recalculatePilotMetrics(updatedPilot)
        .then(() => updatedPilot);
    });
}


export default queryHandler;
