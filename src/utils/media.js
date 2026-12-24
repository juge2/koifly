export const MEDIA_TYPES = ['photo', 'video', 'file'];
export const MAX_MEDIA_TITLE_LENGTH = 200;
export const MAX_MEDIA_CAPTION_LENGTH = 5000;
export const MAX_EXTERNAL_URL_LENGTH = 2048;

const SIZE_UNITS = {
  B: 1,
  KB: 1024,
  MB: 1024 * 1024,
  GB: 1024 * 1024 * 1024,
  TB: 1024 * 1024 * 1024 * 1024
};

const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm'
};

const EXTENSION_MIME_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm'
};


/**
 * Parses human-readable sizes such as "500MB" or "2 GB" into bytes.
 * Bare numbers are treated as bytes.
 * @param {string|number} value
 * @returns {number}
 */
export function parseByteSize(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`Invalid media size "${value}"`);
    }
    return Math.round(value);
  }

  if (typeof value !== 'string') {
    throw new Error(`Invalid media size "${value}"`);
  }

  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?$/);
  if (!match) {
    throw new Error(`Invalid media size "${value}" (use e.g. 500MB or 2GB)`);
  }

  const unit = (match[2] || 'B').toUpperCase();
  const multiplier = SIZE_UNITS[unit];
  if (!multiplier) {
    throw new Error(`Invalid media size unit "${match[2]}" (use B, KB, MB, GB or TB)`);
  }

  return Math.round(Number(match[1]) * multiplier);
}


/**
 * Formats bytes with binary units for display.
 * @param {number|null|undefined} bytes
 * @returns {string}
 */
export function formatByteSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) {
    return '0 B';
  }
  if (value < 1024) {
    return `${Math.round(value)} B`;
  }

  const units = ['KB', 'MB', 'GB', 'TB'];
  let amount = value / 1024;
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex++;
  }

  const rounded = amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10;
  return `${rounded} ${units[unitIndex]}`;
}


export function normalizeMimeType(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.split(';')[0].trim().toLowerCase().slice(0, 100);
}


export function getMimeTypeForFile(file) {
  if (!file) {
    return 'application/octet-stream';
  }
  if (file.type) {
    return normalizeMimeType(file.type);
  }
  const name = file.name || '';
  const dotIndex = name.lastIndexOf('.');
  const extension = dotIndex === -1 ? '' : name.slice(dotIndex + 1).toLowerCase();
  return EXTENSION_MIME_TYPES[extension] || 'application/octet-stream';
}


export function inferMediaType(mimeType) {
  const normalized = normalizeMimeType(mimeType);
  if (normalized.indexOf('image/') === 0) {
    return 'photo';
  }
  if (normalized.indexOf('video/') === 0) {
    return 'video';
  }
  return 'file';
}


export function getExtensionForMimeType(mimeType) {
  return MIME_EXTENSIONS[normalizeMimeType(mimeType)] || 'bin';
}


export function normalizeMediaText(value, maxLength) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).trim().slice(0, maxLength);
}


/**
 * Validates and normalizes an external http(s) media link.
 * @param {*} value
 * @returns {string|null}
 */
export function normalizeExternalMediaUrl(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  if (!text || text.length > MAX_EXTERNAL_URL_LENGTH) {
    return null;
  }

  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    if (url.username || url.password) {
      return null;
    }
    return url.toString();
  } catch (error) {
    return null;
  }
}


function optionalNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}


/**
 * Normalizes optional GPS data. Latitude and longitude must both be present
 * (or both omitted) and within valid coordinate ranges.
 * @param {object} values
 * @returns {{gpsLat: number|null, gpsLng: number|null, gpsAltitude: number|null, error?: string}}
 */
export function normalizeMediaGps(values) {
  const input = values || {};
  const lat = optionalNumber(input.gpsLat);
  const lng = optionalNumber(input.gpsLng);
  const altitude = optionalNumber(input.gpsAltitude);

  if (Number.isNaN(lat) || Number.isNaN(lng) || Number.isNaN(altitude)) {
    return { error: 'GPS coordinates must be numbers.' };
  }
  if ((lat === null) !== (lng === null)) {
    return { error: 'Latitude and longitude must be provided together.' };
  }
  if (lat !== null && (lat < -90 || lat > 90)) {
    return { error: 'Latitude must be between -90 and 90.' };
  }
  if (lng !== null && (lng < -180 || lng > 180)) {
    return { error: 'Longitude must be between -180 and 180.' };
  }

  return { gpsLat: lat, gpsLng: lng, gpsAltitude: altitude };
}


export function normalizeMediaDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}


/**
 * Builds the media fields shown and filtered in the flight list columns.
 * @param {Array<object>|null|undefined} mediaList
 * @returns {{mediaCount: number, mediaSize: number, mediaCaptions: string}}
 */
export function getMediaListSummary(mediaList) {
  const entries = Array.isArray(mediaList)
    ? mediaList.filter(media => media && media.see !== false)
    : [];
  let mediaSize = 0;
  const captions = [];

  entries.forEach(media => {
    const size = Number(media.sizeBytes);
    if (Number.isFinite(size) && size > 0) {
      mediaSize += size;
    }
    const caption = typeof media.caption === 'string' ? media.caption.trim() : '';
    if (caption) {
      captions.push(caption);
    }
  });

  return {
    mediaCount: entries.length,
    mediaSize,
    mediaCaptions: captions.join('\n'),
    mediaCaptionsList: captions
  };
}


/**
 * Serializes a DB media record for API responses.
 * @param {object} record
 * @returns {object}
 */
export function formatMediaForClient(record) {
  if (!record) {
    return null;
  }
  const media = record.get ? record.get({ plain: true }) : record;
  const id = media.id;
  const source = media.source || 'upload';
  const externalUrl = media.externalUrl || null;
  const fileUrl = source === 'upload' ? `/api/media/${id}/file` : null;

  return {
    id,
    pilotId: media.pilotId,
    flightId: media.flightId,
    type: media.type || 'file',
    source,
    title: media.title || '',
    caption: media.caption || '',
    mimeType: media.mimeType || null,
    fileName: media.fileName || null,
    sizeBytes: Number(media.sizeBytes) || 0,
    externalUrl,
    url: fileUrl || externalUrl,
    takenAt: media.takenAt || null,
    gpsLat: media.gpsLat === null || media.gpsLat === undefined ? null : Number(media.gpsLat),
    gpsLng: media.gpsLng === null || media.gpsLng === undefined ? null : Number(media.gpsLng),
    gpsAltitude: media.gpsAltitude === null || media.gpsAltitude === undefined ? null : Number(media.gpsAltitude),
    orientation: media.orientation === null || media.orientation === undefined ? null : Number(media.orientation),
    see: media.see !== false,
    createdAt: media.createdAt,
    updatedAt: media.updatedAt
  };
}


/**
 * Media markers with usable GPS coordinates.
 * @param {Array<object>|null} mediaList
 * @returns {Array<{id: number, lat: number, lng: number, type: string, title: string}>}
 */
export function getMediaMarkerPoints(mediaList) {
  if (!Array.isArray(mediaList)) {
    return [];
  }

  return mediaList.filter(media => (
    media &&
    typeof media.gpsLat === 'number' &&
    typeof media.gpsLng === 'number' &&
    Number.isFinite(media.gpsLat) &&
    Number.isFinite(media.gpsLng)
  )).map(media => ({
    id: media.id,
    lat: media.gpsLat,
    lng: media.gpsLng,
    type: media.type || 'file',
    title: media.title || 'Media'
  }));
}


/**
 * Builds a datetime-local input value from a flight's date and time.
 * @param {string|null} date - yyyy-mm-dd
 * @param {string|null} time - HH:mm or HH:mm:ss
 * @returns {string}
 */
export function buildFlightDateTimeLocal(date, time) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return '';
  }
  let timePart = '00:00';
  if (typeof time === 'string' && /^\d{2}:\d{2}/.test(time)) {
    timePart = time.slice(0, 5);
  }
  return `${date}T${timePart}`;
}


export function formatMediaDate(value) {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toISOString().replace('T', ' ').slice(0, 16);
}


/**
 * Parses a single HTTP bytes range header.
 * @param {string|undefined} header
 * @param {number} size - total file size in bytes
 * @returns {{start: number, end: number}|null|{invalid: true}}
 */
export function parseByteRange(header, size) {
  if (!header) {
    return null;
  }
  if (!Number.isFinite(size) || size <= 0) {
    return { invalid: true };
  }

  const match = String(header).trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) {
    return { invalid: true };
  }

  let start;
  let end;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return { invalid: true };
    }
    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      return { invalid: true };
    }
    end = Math.min(end, size - 1);
  }

  if (start >= size || start < 0) {
    return { invalid: true };
  }

  return { start, end };
}


// Nextcloud/ownCloud public share links serve raw content without a file
// extension. The /preview endpoint returns an inline image and /download
// returns the original file.
const CLOUD_SHARE_PREVIEW_URL = /\/s\/[^/?#]+\/preview\/?(?:[?#]|$)/i;
const CLOUD_SHARE_DOWNLOAD_URL = /\/s\/[^/?#]+\/download\/?(?:[?#]|$)/i;


/**
 * Rewrites Nextcloud/ownCloud public preview links to the original download
 * link, which asks the browser to save the file.
 * @param {string} url
 * @returns {string}
 */
export function getExternalDownloadUrl(url) {
  if (typeof url !== 'string') {
    return url;
  }
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/^(.*\/s\/[^/]+\/)preview\/?$/i);
    if (match) {
      parsed.pathname = `${match[1]}download`;
      return parsed.toString();
    }
  } catch (error) {
    return url;
  }
  return url;
}


/**
 * Returns the direct download URL for uploaded or external media.
 * @param {object} media
 * @returns {string|null}
 */
export function getMediaDownloadUrl(media) {
  if (!media) {
    return null;
  }
  if (media.source === 'upload' && media.url) {
    const separator = media.url.indexOf('?') === -1 ? '?' : '&';
    return `${media.url}${separator}download=1`;
  }
  if (media.source === 'external' && media.externalUrl) {
    return getExternalDownloadUrl(media.externalUrl);
  }
  return media.url || null;
}


/**
 * Returns a suggested download filename for media.
 * @param {object} media
 * @returns {string}
 */
export function getMediaDownloadName(media) {
  if (!media) {
    return 'media';
  }
  if (media.source === 'upload' && media.fileName) {
    return media.fileName;
  }
  return media.fileName || media.title || 'media';
}


export function isDirectMediaUrl(url, type) {
  if (typeof url !== 'string') {
    return false;
  }
  if (type === 'video') {
    return /\.(mp4|m4v|mov|webm)(?:[?#]|$)/i.test(url) ||
      CLOUD_SHARE_DOWNLOAD_URL.test(url);
  }
  if (type === 'photo') {
    return /\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.test(url) ||
      CLOUD_SHARE_PREVIEW_URL.test(url) ||
      CLOUD_SHARE_DOWNLOAD_URL.test(url);
  }
  return false;
}
