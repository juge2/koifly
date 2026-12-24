/* eslint-disable no-console */
'use strict';

// Removes stored files for media records that are already hidden/deleted.
// Run manually after the phase 3 migration: node src/tools/cleanup-orphan-media.js

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}
require('@babel/register');

const Media = require('../orm/models/media').default;
const { getMediaStorage } = require('../server/media/storage-manager');


async function cleanupOrphanMedia() {
  const records = await Media.findAll({
    where: { see: false },
    attributes: ['id', 'source', 'storageId', 'storageKey']
  });

  let deletedFiles = 0;
  let clearedRows = 0;

  for (const record of records) {
    if (record.source !== 'upload' || !record.storageKey || !record.storageId) {
      continue;
    }

    try {
      const storage = await getMediaStorage(record.storageId);
      const deleted = await storage.delete(record.storageKey);
      if (deleted) {
        deletedFiles++;
      }
      await record.update({ storageKey: null, storageId: null }, { silent: true });
      clearedRows++;
    } catch (error) {
      console.error(`Unable to remove media file for record ${record.id}:`, error.message);
    }
  }

  console.log(`Cleaned up ${deletedFiles} orphan media file(s) (${clearedRows} rows updated).`);
}


if (require.main === module) {
  cleanupOrphanMedia()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Media cleanup failed:', error);
      process.exit(1);
    });
}


module.exports = {
  cleanupOrphanMedia
};
