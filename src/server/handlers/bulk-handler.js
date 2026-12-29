import Sequelize from 'sequelize';
import db from '../../orm/sequelize-db';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import normalizeError from '../../errors/normalize-error';
import getAllData from '../helpers/get-all-data';
import { normalizeLastModified } from '../helpers/last-modified';
import { deleteMediaFiles, deleteMediaForFlight } from '../helpers/media-access';
import {
  normalizeGroupIds,
  replaceFlightGroups,
  validateGroupMemberships
} from '../helpers/flight-sharing';
import {
  clearSiteFlightsXcMetrics,
  scheduleSiteFlightsRecalculation
} from '../helpers/recalculate-site-flights';
import { normalizeTags, validateTags } from '../../utils/tags';
import Util from '../../utils/util';
import Flight from '../../orm/models/flights';
import Glider from '../../orm/models/gliders';
import Pilot from '../../orm/models/pilots';
import Site from '../../orm/models/sites';


const { Op } = Sequelize;
const MAX_BULK_IDS = 500;
const DATA_TYPES = ['flight', 'site', 'glider'];
const OPERATIONS = ['update', 'delete'];
const FLIGHT_FIELDS = [
  'siteId',
  'gliderId',
  'date',
  'time',
  'tags',
  'remarks',
  'visibility',
  'groupIds'
];
const SITE_FIELDS = [
  'location',
  'launchAltitude',
  'launchType',
  'visibility',
  'tags',
  'remarks'
];
const GLIDER_FIELDS = [
  'size',
  'enClass',
  'gliderType',
  'manufacturer',
  'inspectionIntervalMonths',
  'inspectionIntervalHours',
  'tags',
  'remarks'
];


function normalizeIds(value) {
  if (!Array.isArray(value)) {
    throw new KoiflyError(errorTypes.BAD_REQUEST, 'Select at least one item');
  }
  const ids = [];
  value.forEach(item => {
    const id = Number(item);
    if (!Number.isInteger(id) || id <= 0) {
      throw new KoiflyError(errorTypes.BAD_REQUEST, 'Selected item ids are invalid');
    }
    if (ids.indexOf(id) === -1) {
      ids.push(id);
    }
  });
  if (!ids.length) {
    throw new KoiflyError(errorTypes.BAD_REQUEST, 'Select at least one item');
  }
  if (ids.length > MAX_BULK_IDS) {
    throw new KoiflyError(
      errorTypes.VALIDATION_ERROR,
      `You can edit at most ${MAX_BULK_IDS} items at once`
    );
  }
  return ids;
}


function normalizeOptionalId(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Selected reference is invalid');
  }
  return id;
}


function normalizeText(value, fieldLabel, maxLength, allowEmpty = true) {
  if (value === null || value === undefined) {
    value = '';
  }
  if (typeof value !== 'string') {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${fieldLabel} must be text`);
  }
  if (!allowEmpty && !value.trim()) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${fieldLabel} is required`);
  }
  if (value.length > maxLength) {
    throw new KoiflyError(
      errorTypes.VALIDATION_ERROR,
      `${fieldLabel} cannot be longer than ${maxLength} characters`
    );
  }
  return value;
}


function normalizeNumber(value, fieldLabel, { min = 0, integer = false } = {}) {
  const number = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(number)) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${fieldLabel} must be a number`);
  }
  if (integer && !Number.isInteger(number)) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${fieldLabel} must be a whole number`);
  }
  if (number < min) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${fieldLabel} is too small`);
  }
  return number;
}


function normalizeTagChanges(field, value, mode) {
  const tagMode = mode || 'replace';
  if (['replace', 'add', 'remove'].indexOf(tagMode) === -1) {
    throw new KoiflyError(errorTypes.BAD_REQUEST, 'Tag edit mode is invalid');
  }
  const tagsError = validateTags(value);
  if (tagsError) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, tagsError);
  }
  return {
    mode: tagMode,
    value: normalizeTags(value)
  };
}


function applyTagChanges(existingTags, tagChanges) {
  const current = normalizeTags(existingTags);
  if (tagChanges.mode === 'replace') {
    return tagChanges.value;
  }
  if (tagChanges.mode === 'add') {
    return normalizeTags(current.concat(tagChanges.value));
  }
  const removeKeys = tagChanges.value.map(tag => tag.toLowerCase());
  return current.filter(tag => removeKeys.indexOf(tag.toLowerCase()) === -1);
}


function getChanges(payload, allowedFields) {
  const changes = payload.changes;
  if (!changes || typeof changes !== 'object') {
    throw new KoiflyError(errorTypes.BAD_REQUEST, 'Bulk change is required');
  }
  if (allowedFields.indexOf(changes.field) === -1) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'This field cannot be bulk edited');
  }
  return changes;
}


async function loadOwnedRecords(Model, ids, pilotId, transaction) {
  const records = await Model.findAll({
    where: {
      id: { [Op.in]: ids },
      pilotId,
      see: true
    },
    transaction
  });
  if (records.length !== ids.length) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }
  return records;
}


function validateDate(value) {
  if (typeof value !== 'string' || !Util.isRightDateFormat(value)) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Date is invalid');
  }
  return value;
}


function validateTime(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Time is invalid');
  }
  return value;
}


async function updateFlights(pilot, ids, changes) {
  const pilotId = pilot.id;

  await db.transaction(async transaction => {
    const flights = await loadOwnedRecords(Flight, ids, pilotId, transaction);
    const field = changes.field;

    if (field === 'tags') {
      const tagChanges = normalizeTagChanges(field, changes.value, changes.mode);
      for (const flight of flights) {
        await flight.update({
          tags: applyTagChanges(flight.tags, tagChanges)
        }, { transaction });
      }
      return;
    }

    if (field === 'visibility') {
      if (['me', 'groups', 'public'].indexOf(changes.value) === -1) {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Flight visibility is invalid');
      }
      const visibility = changes.value;
      let groupIds = [];
      if (visibility === 'groups') {
        groupIds = normalizeGroupIds(changes.groupIds);
        await validateGroupMemberships(pilotId, groupIds);
      }
      for (const flight of flights) {
        await flight.update({ visibility }, { transaction });
        await replaceFlightGroups(
          flight.id,
          visibility === 'groups' ? groupIds : [],
          { transaction }
        );
      }
      return;
    }

    if (field === 'groupIds') {
      const groupIds = normalizeGroupIds(changes.value);
      await validateGroupMemberships(pilotId, groupIds);
      for (const flight of flights) {
        if ((flight.visibility || 'me') !== 'groups') {
          throw new KoiflyError(
            errorTypes.VALIDATION_ERROR,
            'Only group-shared flights can have their groups changed'
          );
        }
        await replaceFlightGroups(flight.id, groupIds, { transaction });
      }
      return;
    }

    const data = {};
    if (field === 'siteId') {
      const siteId = normalizeOptionalId(changes.value);
      if (siteId !== null) {
        const site = await Site.findOne({
          where: { id: siteId, see: true },
          transaction
        });
        if (!site) {
          throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Selected site does not exist');
        }
      }
      data.siteId = siteId;
    } else if (field === 'gliderId') {
      const gliderId = normalizeOptionalId(changes.value);
      if (gliderId !== null) {
        const glider = await Glider.findOne({
          where: { id: gliderId, pilotId, see: true },
          transaction
        });
        if (!glider) {
          throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Selected glider does not exist');
        }
      }
      data.gliderId = gliderId;
    } else if (field === 'date') {
      data.date = validateDate(changes.value);
    } else if (field === 'time') {
      data.time = validateTime(changes.value);
    } else if (field === 'remarks') {
      data.remarks = normalizeText(changes.value, 'Remarks', 10000);
    }

    for (const flight of flights) {
      await flight.update(data, { transaction });
    }
  });
}


async function deleteFlights(pilot, ids) {
  const result = await db.transaction(async transaction => {
    const flights = await loadOwnedRecords(Flight, ids, pilot.id, transaction);
    const mediaRecords = [];
    for (const flight of flights) {
      const records = await deleteMediaForFlight(flight.id, { transaction });
      mediaRecords.push(...(records || []));
      await replaceFlightGroups(flight.id, [], { transaction });
      await flight.update({ see: false }, { transaction });
    }
    return { mediaRecords };
  });
  deleteMediaFiles(result.mediaRecords).catch(() => {});
}


async function updateSites(pilot, ids, changes) {
  const launchTypeChangedIds = [];

  await db.transaction(async transaction => {
    const sites = await loadOwnedRecords(Site, ids, pilot.id, transaction);
    const field = changes.field;

    if (field === 'tags') {
      const tagChanges = normalizeTagChanges(field, changes.value, changes.mode);
      for (const site of sites) {
        await site.update({
          tags: applyTagChanges(site.tags, tagChanges)
        }, { transaction });
      }
      return;
    }

    const data = {};
    if (field === 'location') {
      data.location = normalizeText(changes.value, 'Location', 1000);
    } else if (field === 'launchAltitude') {
      data.launchAltitude = normalizeNumber(changes.value, 'Launch altitude');
    } else if (field === 'launchType') {
      if (changes.value !== 'foot' && changes.value !== 'winch') {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Launch type is invalid');
      }
      data.launchType = changes.value;
    } else if (field === 'visibility') {
      if (changes.value !== 'public' && changes.value !== 'private') {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Site visibility is invalid');
      }
      data.visibility = changes.value;
    } else if (field === 'remarks') {
      data.remarks = normalizeText(changes.value, 'Remarks', 10000);
    }

    for (const site of sites) {
      const launchTypeChanged = field === 'launchType' &&
        site.launchType !== changes.value;
      await site.update(data, { transaction });
      if (launchTypeChanged) {
        await clearSiteFlightsXcMetrics(site.id, { transaction });
        launchTypeChangedIds.push(site.id);
      }
    }
  });

  launchTypeChangedIds.forEach(siteId => scheduleSiteFlightsRecalculation(siteId));
}


async function deleteSites(pilot, ids) {
  await db.transaction(async transaction => {
    const sites = await loadOwnedRecords(Site, ids, pilot.id, transaction);
    for (const site of sites) {
      await site.update({ see: false }, { transaction });
    }
    await Flight.update(
      { siteId: null },
      { where: { siteId: { [Op.in]: ids } }, transaction }
    );
  });
}


async function updateGliders(pilot, ids, changes) {
  await db.transaction(async transaction => {
    const gliders = await loadOwnedRecords(Glider, ids, pilot.id, transaction);
    const field = changes.field;

    if (field === 'tags') {
      const tagChanges = normalizeTagChanges(field, changes.value, changes.mode);
      for (const glider of gliders) {
        await glider.update({
          tags: applyTagChanges(glider.tags, tagChanges)
        }, { transaction });
      }
      return;
    }

    const data = {};
    if (field === 'size') {
      data.size = normalizeText(changes.value, 'Size', 50) || null;
    } else if (field === 'gliderType') {
      const allowed = ['Paraglider', 'Hang glider'];
      if (changes.value === '' || changes.value === null || changes.value === undefined) {
        data.gliderType = null;
      } else if (allowed.indexOf(changes.value) !== -1) {
        data.gliderType = changes.value;
      } else {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Glider type is invalid');
      }
    } else if (field === 'manufacturer') {
      data.manufacturer = normalizeText(changes.value, 'Manufacturer', 100) || null;
    } else if (field === 'enClass') {
      const allowed = ['A', 'B', 'C', 'D', 'CCC'];
      if (changes.value === '' || changes.value === null || changes.value === undefined) {
        data.enClass = null;
      } else if (allowed.indexOf(changes.value) !== -1) {
        data.enClass = changes.value;
      } else {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'EN class is invalid');
      }
    } else if (field === 'inspectionIntervalMonths') {
      data.inspectionIntervalMonths = normalizeNumber(
        changes.value,
        'Inspection interval months',
        { min: 1, integer: true }
      );
    } else if (field === 'inspectionIntervalHours') {
      data.inspectionIntervalHours = normalizeNumber(
        changes.value,
        'Inspection interval hours',
        { min: 1, integer: true }
      );
    } else if (field === 'remarks') {
      data.remarks = normalizeText(changes.value, 'Remarks', 10000);
    }

    for (const glider of gliders) {
      await glider.update(data, { transaction });
    }
  });
}


async function deleteGliders(pilot, ids) {
  await db.transaction(async transaction => {
    const gliders = await loadOwnedRecords(Glider, ids, pilot.id, transaction);
    for (const glider of gliders) {
      await glider.update({ see: false }, { transaction });
    }
    await Flight.update(
      { gliderId: null },
      { where: { gliderId: { [Op.in]: ids } }, transaction }
    );
  });
}


/**
 * Applies one bulk update or soft-delete operation for flights, sites or gliders.
 * @param {object} request
 * @returns {Promise.<object>}
 */
export default async function bulkHandler(request) {
  try {
    const pilotId = request.auth.credentials.userId;
    const pilot = await Pilot.findByPk(pilotId);
    if (!pilot) {
      throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
    }

    const payload = request.payload || {};
    if (DATA_TYPES.indexOf(payload.dataType) === -1) {
      throw new KoiflyError(errorTypes.BAD_REQUEST, 'Bulk data type is invalid');
    }
    if (OPERATIONS.indexOf(payload.operation) === -1) {
      throw new KoiflyError(errorTypes.BAD_REQUEST, 'Bulk operation is invalid');
    }
    const ids = normalizeIds(payload.ids);

    if (payload.operation === 'delete') {
      if (payload.dataType === 'flight') {
        await deleteFlights(pilot, ids);
      } else if (payload.dataType === 'site') {
        await deleteSites(pilot, ids);
      } else {
        await deleteGliders(pilot, ids);
      }
    } else if (payload.dataType === 'flight') {
      const changes = getChanges(payload, FLIGHT_FIELDS);
      await updateFlights(pilot, ids, changes);
    } else if (payload.dataType === 'site') {
      const changes = getChanges(payload, SITE_FIELDS);
      await updateSites(pilot, ids, changes);
    } else {
      const changes = getChanges(payload, GLIDER_FIELDS);
      await updateGliders(pilot, ids, changes);
    }

    const result = await getAllData(pilot, normalizeLastModified(payload.lastModified));
    result.affectedCount = ids.length;
    return result;
  } catch (error) {
    return { error: normalizeError(error) };
  }
}
