import path from 'path';
import {
  inferMediaType,
  normalizeMimeType,
  parseByteSize
} from '../../utils/media';


const DEFAULT_MEDIA_CONFIG = {
  defaultQuota: '2GB',
  maxFileSize: '500MB',
  allowedMimeTypes: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]
};

let cachedConfig = null;


function normalizeStorageId(id, index) {
  const value = typeof id === 'string' ? id.trim() : '';
  if (!value) {
    return `local-${index + 1}`;
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
    throw new Error(`Invalid media storage id "${value}" (use letters, numbers, "_" or "-")`);
  }
  return value;
}


/**
 * Validates and normalizes raw media configuration from secrets.
 * @param {object} raw
 * @param {string} rootPath - base for relative storage paths
 * @returns {object}
 */
export function parseMediaConfig(raw, rootPath) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Missing media configuration in src/secrets.js (see src/secrets-sample.js)');
  }
  if (!Array.isArray(raw.storages) || !raw.storages.length) {
    throw new Error('media.storages must contain at least one storage entry');
  }

  const basePath = rootPath || process.cwd();
  const usedIds = {};
  const storages = raw.storages.map((storage, index) => {
    if (!storage || typeof storage !== 'object') {
      throw new Error(`media.storages[${index}] must be an object`);
    }
    const id = normalizeStorageId(storage.id, index);
    if (usedIds[id]) {
      throw new Error(`Duplicate media storage id "${id}"`);
    }
    usedIds[id] = true;

    const type = storage.type || 'local';
    if (type !== 'local') {
      throw new Error(`Unsupported media storage type "${type}" for storage "${id}"`);
    }
    if (typeof storage.path !== 'string' || !storage.path.trim()) {
      throw new Error(`media storage "${id}" requires a path`);
    }

    const storagePath = path.isAbsolute(storage.path)
      ? path.normalize(storage.path)
      : path.resolve(basePath, storage.path);

    return { id, type, path: storagePath };
  });

  const defaultQuotaBytes = parseByteSize(raw.defaultQuota !== undefined
    ? raw.defaultQuota
    : DEFAULT_MEDIA_CONFIG.defaultQuota);
  const maxFileBytes = parseByteSize(raw.maxFileSize !== undefined
    ? raw.maxFileSize
    : DEFAULT_MEDIA_CONFIG.maxFileSize);

  if (defaultQuotaBytes <= 0) {
    throw new Error('media.defaultQuota must be greater than 0');
  }
  if (maxFileBytes <= 0) {
    throw new Error('media.maxFileSize must be greater than 0');
  }

  const pilotQuotaBytes = {};
  if (raw.pilotQuota !== undefined) {
    if (!raw.pilotQuota || typeof raw.pilotQuota !== 'object' || Array.isArray(raw.pilotQuota)) {
      throw new Error('media.pilotQuota must be an object keyed by pilot email');
    }
    Object.keys(raw.pilotQuota).forEach(email => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail) {
        throw new Error('media.pilotQuota contains an empty email');
      }
      const quota = parseByteSize(raw.pilotQuota[email]);
      if (quota <= 0) {
        throw new Error(`media.pilotQuota for ${email} must be greater than 0`);
      }
      pilotQuotaBytes[normalizedEmail] = quota;
    });
  }

  const rawMimeTypes = raw.allowedMimeTypes !== undefined
    ? raw.allowedMimeTypes
    : DEFAULT_MEDIA_CONFIG.allowedMimeTypes;
  if (!Array.isArray(rawMimeTypes) || !rawMimeTypes.length) {
    throw new Error('media.allowedMimeTypes must contain at least one MIME type');
  }
  const allowedMimeTypes = [];
  rawMimeTypes.forEach(mime => {
    const normalized = normalizeMimeType(mime);
    if (!normalized) {
      throw new Error('media.allowedMimeTypes contains an invalid MIME type');
    }
    if (allowedMimeTypes.indexOf(normalized) === -1) {
      allowedMimeTypes.push(normalized);
    }
  });

  return {
    storages,
    defaultQuotaBytes,
    maxFileBytes,
    pilotQuotaBytes,
    allowedMimeTypes
  };
}


/**
 * @returns {object} normalized media config, cached for the server lifetime
 */
export function getMediaConfig() {
  if (!cachedConfig) {
    // Lazy require: config/variables validates NODE_ENV and loads secrets,
    // which isn't needed for pure config parsing tests.
    const config = require('../../config/variables');
    cachedConfig = parseMediaConfig(config.media, config.paths.root);
  }
  return cachedConfig;
}


export function resetMediaConfigCache() {
  cachedConfig = null;
}


export function getPilotQuotaBytes(mediaConfig, pilot) {
  const email = pilot && pilot.email ? String(pilot.email).toLowerCase() : '';
  if (email && mediaConfig.pilotQuotaBytes[email] !== undefined) {
    return mediaConfig.pilotQuotaBytes[email];
  }
  return mediaConfig.defaultQuotaBytes;
}


export function isAllowedMediaMimeType(mediaConfig, mimeType) {
  return mediaConfig.allowedMimeTypes.indexOf(normalizeMimeType(mimeType)) !== -1;
}


export function getMediaTypeForMimeType(mimeType) {
  return inferMediaType(mimeType);
}
