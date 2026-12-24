const exifr = require('exifr');
const fs = require('fs');

const EXIF_OPTIONS = {
  tiff: true,
  ifd0: true,
  exif: true,
  gps: true,
  translateValues: false,
  reviveValues: false,
  mergeOutput: true
};

const MAX_WEBP_CHUNK_SIZE = 10 * 1024 * 1024;
const MAX_WEBP_CHUNKS = 64;


function finiteNumber(value) {
  if (value && typeof value === 'object' && typeof value.length === 'number' && value.length > 0) {
    value = value[0];
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}


function parseExifDate(value) {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    const match = text.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (match) {
      const date = new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        Number(match[4]),
        Number(match[5]),
        Number(match[6])
      );
      return Number.isNaN(date.getTime()) ? null : date;
    }
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}


/**
 * Reads the EXIF chunk from a WebP RIFF container. exifr doesn't detect WebP
 * files itself, but parses the embedded TIFF/EXIF payload from a buffer.
 * @param {string} filePath
 * @returns {Promise.<Buffer|null>}
 */
async function readWebpExifChunk(filePath) {
  let handle;
  try {
    handle = await fs.promises.open(filePath, 'r');
  } catch (error) {
    return null;
  }

  try {
    const header = Buffer.alloc(12);
    const headerRead = await handle.read(header, 0, 12, 0);
    if (headerRead.bytesRead < 12 ||
      header.toString('latin1', 0, 4) !== 'RIFF' ||
      header.toString('latin1', 8, 12) !== 'WEBP'
    ) {
      return null;
    }

    const chunkHeader = Buffer.alloc(8);
    let offset = 12;
    for (let chunkIndex = 0; chunkIndex < MAX_WEBP_CHUNKS; chunkIndex++) {
      const readResult = await handle.read(chunkHeader, 0, 8, offset);
      if (readResult.bytesRead < 8) {
        return null;
      }
      const chunkId = chunkHeader.toString('latin1', 0, 4);
      const chunkSize = chunkHeader.readUInt32LE(4);
      if (chunkSize <= 0 || chunkSize > MAX_WEBP_CHUNK_SIZE) {
        return null;
      }
      if (chunkId === 'EXIF') {
        const data = Buffer.alloc(chunkSize);
        const dataRead = await handle.read(data, 0, chunkSize, offset + 8);
        let payload = data.slice(0, dataRead.bytesRead);
        if (payload.length >= 6 && payload.toString('latin1', 0, 4) === 'Exif') {
          payload = payload.slice(6);
        }
        return payload.length ? payload : null;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return null;
  } catch (error) {
    return null;
  } finally {
    await handle.close().catch(() => {});
  }
}


/**
 * Reads the supported EXIF fields from an uploaded photo. Failures and files
 * without EXIF metadata simply yield empty metadata; uploads still succeed.
 * @param {string|null} filePath
 * @returns {Promise.<{gpsLat: number|null, gpsLng: number|null, gpsAltitude: number|null, takenAt: Date|null, orientation: number|null}>}
 */
function emptyPhotoMetadata() {
  return {
    gpsLat: null,
    gpsLng: null,
    gpsAltitude: null,
    takenAt: null,
    orientation: null
  };
}


function normalizePhotoMetadata(metadata) {
  const result = emptyPhotoMetadata();
  if (!metadata || typeof metadata !== 'object') {
    return result;
  }

  const lat = finiteNumber(metadata.latitude !== undefined ? metadata.latitude : metadata.GPSLatitude);
  const lng = finiteNumber(metadata.longitude !== undefined ? metadata.longitude : metadata.GPSLongitude);
  if (lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
    result.gpsLat = lat;
    result.gpsLng = lng;
  }

  const altitude = finiteNumber(metadata.GPSAltitude);
  if (altitude !== null) {
    const altitudeRef = finiteNumber(metadata.GPSAltitudeRef);
    result.gpsAltitude = altitudeRef === 1 ? -Math.abs(altitude) : altitude;
  }

  result.takenAt = parseExifDate(
    metadata.DateTimeOriginal || metadata.CreateDate || metadata.ModifyDate
  );

  const orientation = finiteNumber(metadata.Orientation);
  if (orientation !== null && orientation >= 1 && orientation <= 8) {
    result.orientation = Math.round(orientation);
  }

  return result;
}


/**
 * Reads the EXIF chunk from a WebP RIFF container held in memory. The buffer
 * may be truncated (for example a partial range download), in which case the
 * chunk is only used when it is fully contained.
 * @param {Buffer} buffer
 * @returns {Buffer|null}
 */
function readWebpExifChunkFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 ||
    buffer.toString('latin1', 0, 4) !== 'RIFF' ||
    buffer.toString('latin1', 8, 12) !== 'WEBP'
  ) {
    return null;
  }

  let offset = 12;
  for (let chunkIndex = 0;
    chunkIndex < MAX_WEBP_CHUNKS && offset + 8 <= buffer.length;
    chunkIndex++
  ) {
    const chunkId = buffer.toString('latin1', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkSize <= 0 || chunkSize > MAX_WEBP_CHUNK_SIZE) {
      return null;
    }
    if (chunkId === 'EXIF') {
      const start = offset + 8;
      const end = Math.min(start + chunkSize, buffer.length);
      if (end <= start) {
        return null;
      }
      let payload = buffer.slice(start, end);
      if (payload.length >= 6 && payload.toString('latin1', 0, 4) === 'Exif') {
        payload = payload.slice(6);
      }
      return payload.length ? payload : null;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
}


/**
 * Reads the supported EXIF fields from an in-memory image buffer. Used for
 * external media where only a partial download of the original is available.
 * @param {Buffer} buffer
 * @returns {Promise.<{gpsLat: number|null, gpsLng: number|null, gpsAltitude: number|null, takenAt: Date|null, orientation: number|null}>}
 */
export async function extractPhotoMetadataFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return emptyPhotoMetadata();
  }

  try {
    const webpExif = readWebpExifChunkFromBuffer(buffer);
    const metadata = await exifr.parse(webpExif || buffer, EXIF_OPTIONS);
    return normalizePhotoMetadata(metadata);
  } catch (error) {
    return emptyPhotoMetadata();
  }
}


/**
 * Reads the supported EXIF fields from an uploaded photo. Failures and files
 * without EXIF metadata simply yield empty metadata; uploads still succeed.
 * @param {string|null} filePath
 * @returns {Promise.<{gpsLat: number|null, gpsLng: number|null, gpsAltitude: number|null, takenAt: Date|null, orientation: number|null}>}
 */
export async function extractPhotoMetadata(filePath) {
  if (!filePath) {
    return emptyPhotoMetadata();
  }

  let metadata;
  try {
    const webpExif = await readWebpExifChunk(filePath);
    metadata = await exifr.parse(webpExif || filePath, EXIF_OPTIONS);
  } catch (error) {
    return emptyPhotoMetadata();
  }

  return normalizePhotoMetadata(metadata);
}


export default {
  extractPhotoMetadata
};
