import Media from '../../orm/models/media';
import { getMediaConfig, getPilotQuotaBytes } from './media-config';


/**
 * Computes a pilot's uploaded-media usage and quota. External links do not
 * count towards the quota.
 * @param {object} pilot - pilot record or { id, email }
 * @returns {Promise.<{usedBytes: number, quotaBytes: number, remainingBytes: number, maxFileBytes: number}>}
 */
export async function getMediaQuota(pilot, mediaConfigOverride) {
  const mediaConfig = mediaConfigOverride || getMediaConfig();
  const used = await Media.sum('sizeBytes', {
    where: {
      pilotId: pilot.id,
      source: 'upload',
      see: true
    }
  });
  const usedBytes = Math.max(0, Number(used) || 0);
  const quotaBytes = getPilotQuotaBytes(mediaConfig, pilot);

  return {
    usedBytes,
    quotaBytes,
    remainingBytes: Math.max(0, quotaBytes - usedBytes),
    maxFileBytes: mediaConfig.maxFileBytes
  };
}


const pilotLocks = {};


export function withPilotMediaLock(pilotId, task) {
  const key = String(pilotId);
  const previous = pilotLocks[key] || Promise.resolve();
  const run = previous.catch(() => {}).then(task);

  const tail = run.catch(() => {});
  pilotLocks[key] = tail;
  tail.then(() => {
    if (pilotLocks[key] === tail) {
      delete pilotLocks[key];
    }
  });

  return run;
}


export default getMediaQuota;
