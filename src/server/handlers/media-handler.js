import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import normalizeError from '../../errors/normalize-error';
import Media from '../../orm/models/media';
import Pilot from '../../orm/models/pilots';
import {
  MAX_MEDIA_CAPTION_LENGTH,
  MAX_MEDIA_TITLE_LENGTH,
  MEDIA_TYPES,
  formatByteSize,
  formatMediaForClient,
  inferMediaType,
  normalizeExternalMediaUrl,
  normalizeMediaDate,
  normalizeMediaGps,
  normalizeMediaText,
  normalizeMimeType,
  parseByteRange
} from '../../utils/media';
import getAccessibleFlight from '../helpers/get-accessible-flight';
import getOptionalPilotId from '../helpers/get-optional-pilot-id';
import {
  getAccessibleMedia,
  getOwnedFlight,
  getOwnedMedia,
  removeMediaFromFlightNotes,
  touchFlight
} from '../helpers/media-access';
import { getMediaConfig, isAllowedMediaMimeType } from '../helpers/media-config';
import { getMediaQuota, withPilotMediaLock } from '../helpers/media-quota';
import { extractExternalPhotoMetadata } from '../media/external-metadata';
import { extractPhotoMetadata } from '../media/metadata';
import {
  generateMediaStorageKey,
  getMediaStorage,
  selectMediaStorage
} from '../media/storage-manager';


function sanitizeFileName(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const base = value.replace(/\\/g, '/').split('/').pop();
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned ? cleaned.slice(0, 255) : null;
}


function sanitizeHeaderFileName(value) {
  return String(value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"\\]/g, '_')
    .slice(0, 200);
}


function defaultTitleFromFileName(fileName) {
  if (!fileName) {
    return 'Untitled';
  }
  const dotIndex = fileName.lastIndexOf('.');
  const base = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
  return normalizeMediaText(base, MAX_MEDIA_TITLE_LENGTH) || 'Untitled';
}


function validateMediaTextFields(payload, requireTitle) {
  const title = payload.title === undefined
    ? undefined
    : normalizeMediaText(payload.title, MAX_MEDIA_TITLE_LENGTH + 1);
  if (title !== undefined && title.length > MAX_MEDIA_TITLE_LENGTH) {
    throw new KoiflyError(
      errorTypes.VALIDATION_ERROR,
      `Media title cannot exceed ${MAX_MEDIA_TITLE_LENGTH} characters.`
    );
  }
  if (requireTitle && !title) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Media title is required.');
  }

  const caption = payload.caption === undefined
    ? undefined
    : normalizeMediaText(payload.caption, MAX_MEDIA_CAPTION_LENGTH + 1);
  if (caption !== undefined && caption.length > MAX_MEDIA_CAPTION_LENGTH) {
    throw new KoiflyError(
      errorTypes.VALIDATION_ERROR,
      `Media caption cannot exceed ${MAX_MEDIA_CAPTION_LENGTH} characters.`
    );
  }

  return { title, caption };
}


function validateMediaType(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  if (MEDIA_TYPES.indexOf(value) === -1) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Media type is invalid.');
  }
  return value;
}


function optionalOrientation(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 8) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Photo orientation must be between 1 and 8.');
  }
  return number;
}


async function getPilotForQuota(pilotId) {
  const pilot = await Pilot.findByPk(pilotId);
  if (!pilot) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }
  return pilot;
}


/**
 * GET /api/flights/{flightId}/media
 */
async function listFlightMedia(request) {
  const pilotId = getOptionalPilotId(request);
  try {
    const flight = await getAccessibleFlight(pilotId, request.params.flightId, {
      attributes: ['id', 'pilotId']
    });
    const records = await Media.findAll({
      where: { flightId: flight.id, see: true },
      order: [['createdAt', 'ASC'], ['id', 'ASC']]
    });
    const isOwner = pilotId !== null && Number(pilotId) === Number(flight.pilotId);
    let quota = null;
    if (isOwner) {
      const pilot = await getPilotForQuota(flight.pilotId);
      quota = await getMediaQuota(pilot);
    }
    const media = records.map(record => {
      const formatted = formatMediaForClient(record);
      if (!isOwner) {
        delete formatted.pilotId;
      }
      return formatted;
    });
    return { media, quota };
  } catch (error) {
    return { error: normalizeError(error) };
  }
}


/**
 * POST /api/flights/{flightId}/media?csrf=...&fileName=...&mimeType=...
 * Raw request body is streamed to disk.
 */
async function uploadFlightMedia(request) {
  const pilotId = request.auth.credentials.userId;
  let upload = null;
  let storage = null;
  let committed = false;

  try {
    const mediaConfig = getMediaConfig();
    const flight = await getOwnedFlight(pilotId, request.params.flightId);
    const pilot = await getPilotForQuota(pilotId);

    const fileName = sanitizeFileName(request.query.fileName) || 'upload';
    const mimeType = normalizeMimeType(request.query.mimeType || request.headers['content-type']);
    if (!mimeType || !isAllowedMediaMimeType(mediaConfig, mimeType)) {
      throw new KoiflyError(
        errorTypes.UNSUPPORTED_MEDIA_TYPE,
        `Media type "${mimeType || 'unknown'}" is not allowed.`
      );
    }

    const contentLength = Number(request.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > mediaConfig.maxFileBytes) {
      throw new KoiflyError(
        errorTypes.FILE_TOO_LARGE,
        `File exceeds the maximum allowed size (${formatByteSize(mediaConfig.maxFileBytes)}).`
      );
    }

    const quotaBefore = await getMediaQuota(pilot);
    if (quotaBefore.remainingBytes <= 0) {
      throw new KoiflyError(
        errorTypes.MEDIA_QUOTA_EXCEEDED,
        `Media quota exceeded (${formatByteSize(quotaBefore.quotaBytes)} used).`
      );
    }
    if (Number.isFinite(contentLength) && contentLength > quotaBefore.remainingBytes) {
      throw new KoiflyError(
        errorTypes.MEDIA_QUOTA_EXCEEDED,
        `File is too large for the remaining media quota (${formatByteSize(quotaBefore.remainingBytes)} left).`
      );
    }

    const sizeHint = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 1;
    storage = await selectMediaStorage(sizeHint);
    const storageKey = generateMediaStorageKey(pilotId, flight.id, mimeType);
    upload = await storage.createUpload(storageKey, request.payload, {
      maxBytes: mediaConfig.maxFileBytes
    });

    const mediaType = inferMediaType(mimeType);
    let metadata = {
      gpsLat: null,
      gpsLng: null,
      gpsAltitude: null,
      takenAt: null,
      orientation: null
    };
    if (mediaType === 'photo') {
      metadata = await extractPhotoMetadata(upload.localPath);
    }

    const titleFromQuery = validateMediaTextFields({ title: request.query.title }, false).title;
    const title = titleFromQuery || defaultTitleFromFileName(fileName);

    const result = await withPilotMediaLock(pilotId, async () => {
      const quota = await getMediaQuota(pilot);
      if (upload.sizeBytes > quota.remainingBytes) {
        throw new KoiflyError(
          errorTypes.MEDIA_QUOTA_EXCEEDED,
          `File is too large for the remaining media quota (${formatByteSize(quota.remainingBytes)} left).`
        );
      }

      await upload.commit();
      committed = true;

      let record;
      try {
        record = await Media.create({
          pilotId: pilot.id,
          flightId: flight.id,
          type: mediaType,
          source: 'upload',
          title,
          caption: '',
          mimeType,
          fileName,
          sizeBytes: upload.sizeBytes,
          storageId: storage.id,
          storageKey,
          externalUrl: null,
          takenAt: metadata.takenAt,
          gpsLat: metadata.gpsLat,
          gpsLng: metadata.gpsLng,
          gpsAltitude: metadata.gpsAltitude,
          orientation: metadata.orientation,
          see: true
        });
      } catch (error) {
        await storage.delete(storageKey).catch(() => {});
        committed = false;
        throw error;
      }

      await touchFlight(flight);
      const updatedQuota = await getMediaQuota(pilot);
      return {
        media: formatMediaForClient(record),
        quota: updatedQuota
      };
    });

    return result;
  } catch (error) {
    if (upload && !committed) {
      await upload.abort().catch(() => {});
    }
    return { error: normalizeError(error, errorTypes.DB_WRITE_ERROR) };
  }
}


/**
 * POST /api/flights/{flightId}/media/external
 */
async function createExternalMedia(request) {
  const pilotId = request.auth.credentials.userId;
  try {
    const flight = await getOwnedFlight(pilotId, request.params.flightId);
    const payload = request.payload || {};
    const externalUrl = normalizeExternalMediaUrl(payload.externalUrl);
    if (!externalUrl) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'External media link must be a valid http or https URL.'
      );
    }

    const text = validateMediaTextFields(payload, false);
    const title = text.title || 'External media';
    const caption = text.caption || '';
    const type = validateMediaType(payload.type, 'file');

    const gps = normalizeMediaGps(payload);
    if (gps.error) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, gps.error);
    }
    const takenAt = normalizeMediaDate(payload.takenAt);
    if (takenAt === undefined) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Taken date is invalid.');
    }
    const orientation = optionalOrientation(payload.orientation);

    const record = await Media.create({
      pilotId: pilotId,
      flightId: flight.id,
      type,
      source: 'external',
      title,
      caption,
      mimeType: null,
      fileName: null,
      sizeBytes: 0,
      storageId: null,
      storageKey: null,
      externalUrl,
      takenAt,
      gpsLat: gps.gpsLat,
      gpsLng: gps.gpsLng,
      gpsAltitude: gps.gpsAltitude,
      orientation,
      see: true
    });

    await touchFlight(flight);
    const pilot = await getPilotForQuota(pilotId);
    const quota = await getMediaQuota(pilot);
    return {
      media: formatMediaForClient(record),
      quota
    };
  } catch (error) {
    return { error: normalizeError(error, errorTypes.DB_WRITE_ERROR) };
  }
}


/**
 * PATCH /api/media/{mediaId}
 */
async function updateMedia(request) {
  const pilotId = request.auth.credentials.userId;
  try {
    const media = await getOwnedMedia(pilotId, request.params.mediaId);
    const payload = request.payload || {};
    const changes = {};

    const text = validateMediaTextFields(payload, false);
    if (text.title !== undefined) {
      changes.title = text.title;
    }
    if (text.caption !== undefined) {
      changes.caption = text.caption;
    }
    if (payload.type !== undefined) {
      changes.type = validateMediaType(payload.type, media.type);
    }
    if (payload.externalUrl !== undefined) {
      if (media.source !== 'external') {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Only external media has a link.');
      }
      const externalUrl = normalizeExternalMediaUrl(payload.externalUrl);
      if (!externalUrl) {
        throw new KoiflyError(
          errorTypes.VALIDATION_ERROR,
          'External media link must be a valid http or https URL.'
        );
      }
      changes.externalUrl = externalUrl;
    }
    if (payload.gpsLat !== undefined ||
      payload.gpsLng !== undefined ||
      payload.gpsAltitude !== undefined
    ) {
      const gps = normalizeMediaGps(payload);
      if (gps.error) {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, gps.error);
      }
      changes.gpsLat = gps.gpsLat;
      changes.gpsLng = gps.gpsLng;
      changes.gpsAltitude = gps.gpsAltitude;
    }
    if (payload.takenAt !== undefined) {
      const takenAt = normalizeMediaDate(payload.takenAt);
      if (takenAt === undefined) {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Taken date is invalid.');
      }
      changes.takenAt = takenAt;
    }
    if (payload.orientation !== undefined) {
      changes.orientation = optionalOrientation(payload.orientation);
    }

    const updated = await media.update(changes);
    await touchFlight(media.flightId);
    const pilot = await getPilotForQuota(pilotId);
    const quota = await getMediaQuota(pilot);
    return {
      media: formatMediaForClient(updated),
      quota
    };
  } catch (error) {
    return { error: normalizeError(error, errorTypes.DB_WRITE_ERROR) };
  }
}


/**
 * DELETE /api/media/{mediaId}
 */
async function deleteMedia(request) {
  const pilotId = request.auth.credentials.userId;
  try {
    const media = await getOwnedMedia(pilotId, request.params.mediaId);
    const hasStoredFile = media.source === 'upload' && media.storageKey && media.storageId;

    const deleted = await media.update({ see: false });
    const flightNotes = await removeMediaFromFlightNotes(media.flightId, media.id);
    await touchFlight(media.flightId);

    if (hasStoredFile) {
      try {
        const storage = await getMediaStorage(media.storageId);
        await storage.delete(media.storageKey);
        await media.update(
          { storageId: null, storageKey: null },
          { silent: true }
        );
      } catch (error) {
        // The row is already hidden; the orphan cleanup tool retries the file.
        // eslint-disable-next-line no-console
        console.error('Unable to delete media file:', error);
      }
    }

    const pilot = await getPilotForQuota(pilotId);
    const quota = await getMediaQuota(pilot);

    return {
      media: formatMediaForClient(deleted),
      quota,
      flightNotes
    };
  } catch (error) {
    return { error: normalizeError(error, errorTypes.DB_WRITE_ERROR) };
  }
}


/**
 * GET /api/media/quota
 * Returns the current pilot's uploaded-media usage and quota.
 */
async function getMediaQuotaHandler(request) {
  const pilotId = request.auth.credentials.userId;
  try {
    const pilot = await getPilotForQuota(pilotId);
    const quota = await getMediaQuota(pilot);
    return { quota };
  } catch (error) {
    return { error: normalizeError(error, errorTypes.DB_READ_ERROR) };
  }
}


/**
 * GET /api/media/{mediaId}/file
 * Streams uploaded media with byte-range support for video seeking.
 */
async function getMediaFile(request, h) {
  const pilotId = getOptionalPilotId(request);
  try {
    const media = await getAccessibleMedia(pilotId, request.params.mediaId);
    if (media.source !== 'upload' || !media.storageKey) {
      throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
    }

    const storage = await getMediaStorage(media.storageId);
    const stat = await storage.stat(media.storageKey);
    if (!stat) {
      throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
    }

    const range = parseByteRange(request.headers.range, stat.size);
    if (range && range.invalid) {
      return h
        .response({ error: normalizeError(new KoiflyError(errorTypes.BAD_REQUEST)) })
        .code(416)
        .type('application/json')
        .header('Content-Range', `bytes */${stat.size}`);
    }

    const headers = {
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
      'Content-Type': media.mimeType || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    };
    const safeName = sanitizeHeaderFileName(media.fileName || `media-${media.id}`);
    const isDownload = request.query && (
      request.query.download === '1' || request.query.download === 'true'
    );
    headers['Content-Disposition'] =
      `${isDownload ? 'attachment' : 'inline'}; filename="${safeName}"`;

    let response;
    if (range) {
      headers['Content-Length'] = String(range.end - range.start + 1);
      headers['Content-Range'] = `bytes ${range.start}-${range.end}/${stat.size}`;
      const stream = await storage.createReadStream(media.storageKey, {
        start: range.start,
        end: range.end
      });
      response = h.response(stream).code(206);
    } else {
      headers['Content-Length'] = String(stat.size);
      const stream = await storage.createReadStream(media.storageKey);
      response = h.response(stream).code(200);
    }

    Object.keys(headers).forEach(name => {
      response.header(name, headers[name]);
    });
    return response;
  } catch (error) {
    const normalized = normalizeError(error);
    let code = 500;
    if (normalized.type === errorTypes.RECORD_NOT_FOUND) {
      code = 404;
    } else if (normalized.type === errorTypes.AUTHENTICATION_ERROR) {
      code = 401;
    }
    return h
      .response({ error: normalized })
      .code(code)
      .type('application/json');
  }
}


/**
 * POST /api/media/external/metadata
 * Reads EXIF data from a public external photo link without persisting it.
 */
async function extractExternalMetadata(request) {
  const payload = request.payload || {};
  const externalUrl = normalizeExternalMediaUrl(payload.externalUrl);
  if (!externalUrl) {
    return {
      error: new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'External media link must be a valid http or https URL.'
      )
    };
  }

  try {
    const result = await extractExternalPhotoMetadata(externalUrl);
    const metadata = result.metadata;
    return {
      metadata: {
        takenAt: metadata.takenAt ? metadata.takenAt.toISOString() : null,
        gpsLat: metadata.gpsLat,
        gpsLng: metadata.gpsLng,
        gpsAltitude: metadata.gpsAltitude,
        orientation: metadata.orientation
      }
    };
  } catch (error) {
    return {
      error: new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'Could not read EXIF metadata from the external link. ' +
        'Make sure it is a public image link and that the original file is accessible.'
      )
    };
  }
}


const mediaHandlers = {
  listFlightMedia,
  uploadFlightMedia,
  createExternalMedia,
  extractExternalMetadata,
  updateMedia,
  deleteMedia,
  getMediaFile,
  getMediaQuota: getMediaQuotaHandler
};


export default mediaHandlers;
