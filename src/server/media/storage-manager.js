import crypto from 'crypto';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import { getExtensionForMimeType } from '../../utils/media';
import { getMediaConfig } from '../helpers/media-config';
import LocalStorage from './local-storage';


let storageInstances = null;
let initPromise = null;


function createDrivers(mediaConfig) {
  return mediaConfig.storages.map(storage => {
    if (storage.type === 'local') {
      return new LocalStorage(storage);
    }
    throw new Error(`Unsupported media storage type "${storage.type}"`);
  });
}


/**
 * Creates storage drivers from configuration and initializes their folders.
 * @returns {Promise.<Array<object>>}
 */
export function initMediaStorages() {
  if (!initPromise) {
    const mediaConfig = getMediaConfig();
    storageInstances = createDrivers(mediaConfig);
    initPromise = Promise
      .all(storageInstances.map(storage => storage.init()))
      .catch(error => {
        initPromise = null;
        storageInstances = null;
        throw error;
      });
  }
  return initPromise.then(() => storageInstances);
}


export function resetMediaStorages() {
  storageInstances = null;
  initPromise = null;
}


export async function getMediaStorages() {
  if (!storageInstances) {
    await initMediaStorages();
  }
  return storageInstances;
}


export async function getMediaStorage(storageId) {
  const storages = await getMediaStorages();
  const storage = storages.find(item => item.id === storageId);
  if (!storage) {
    throw new KoiflyError(
      errorTypes.MEDIA_STORAGE_ERROR,
      `Media storage "${storageId}" is not configured.`
    );
  }
  return storage;
}


/**
 * Picks the first configured storage with enough free space. Unknown free
 * space (null, e.g. future cloud drivers) is treated as available.
 * @param {number} [requiredBytes]
 * @returns {Promise.<object>}
 */
export async function selectMediaStorage(requiredBytes = 1) {
  const storages = await getMediaStorages();
  for (let i = 0; i < storages.length; i++) {
    const free = await storages[i].freeSpace();
    if (free === null || free >= requiredBytes) {
      return storages[i];
    }
  }
  throw new KoiflyError(
    errorTypes.MEDIA_STORAGE_ERROR,
    'Not enough free disk space for this upload.'
  );
}


/**
 * Server-generated storage key; never includes user-supplied path segments.
 * @param {number} pilotId
 * @param {number} flightId
 * @param {string} mimeType
 * @returns {string}
 */
export function generateMediaStorageKey(pilotId, flightId, mimeType) {
  const suffix = crypto.randomBytes(8).toString('hex');
  const extension = getExtensionForMimeType(mimeType);
  return `pilots/${pilotId}/flights/${flightId}/${Date.now()}-${suffix}.${extension}`;
}
