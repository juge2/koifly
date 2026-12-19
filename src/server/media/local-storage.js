import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pipeline, Transform } from 'stream';
import { promisify } from 'util';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';

const pipelineAsync = promisify(pipeline);
const STAGING_DIRNAME = '.staging';
const STAGING_MAX_AGE_MS = 24 * 60 * 60 * 1000;


function randomSuffix() {
  return crypto.randomBytes(8).toString('hex');
}


/**
 * Local filesystem storage driver. Owns one configured storage path and keeps
 * files under generated relative keys. Implements the small driver interface
 * that future cloud storage drivers can also provide.
 */
export default class LocalStorage {
  constructor({ id, type = 'local', path: rootPath }) {
    this.id = id;
    this.type = type;
    this.rootPath = rootPath;
    this.stagingPath = path.join(rootPath, STAGING_DIRNAME);
    this.initialized = null;
  }

  init() {
    if (!this.initialized) {
      this.initialized = Promise.resolve()
        .then(() => fs.promises.mkdir(this.rootPath, { recursive: true }))
        .then(() => fs.promises.mkdir(this.stagingPath, { recursive: true }))
        .then(() => this.cleanupStaging())
        .catch(error => {
          this.initialized = null;
          throw error;
        });
    }
    return this.initialized;
  }

  async cleanupStaging() {
    let entries;
    try {
      entries = await fs.promises.readdir(this.stagingPath);
    } catch (error) {
      return;
    }

    const cutoff = Date.now() - STAGING_MAX_AGE_MS;
    await Promise.all(entries.map(async entry => {
      const entryPath = path.join(this.stagingPath, entry);
      try {
        const stat = await fs.promises.stat(entryPath);
        if (stat.isFile() && stat.mtimeMs < cutoff) {
          await fs.promises.unlink(entryPath);
        }
      } catch (error) {
        // Another process may have cleaned it up already.
      }
    }));
  }

  resolveKey(key) {
    if (typeof key !== 'string' || !key || path.isAbsolute(key)) {
      throw new KoiflyError(errorTypes.MEDIA_STORAGE_ERROR, 'Invalid media storage key.');
    }
    const resolved = path.resolve(this.rootPath, key);
    const rootWithSep = this.rootPath.endsWith(path.sep) ? this.rootPath : this.rootPath + path.sep;
    if (!resolved.startsWith(rootWithSep)) {
      throw new KoiflyError(errorTypes.MEDIA_STORAGE_ERROR, 'Invalid media storage key.');
    }
    return resolved;
  }

  async freeSpace() {
    try {
      const stats = await fs.promises.statfs(this.rootPath);
      return Number(stats.bavail) * Number(stats.bsize);
    } catch (error) {
      return null;
    }
  }

  /**
   * Streams a file into a staging file. Nothing is visible under the final key
   * until commit() is called, so failed/quota-rejected uploads leave no media.
   * @param {string} key
   * @param {NodeJS.ReadableStream} readable
   * @param {{maxBytes?: number}} [options]
   * @returns {Promise.<{sizeBytes: number, localPath: string, commit: function, abort: function}>}
   */
  async createUpload(key, readable, options = {}) {
    await this.init();
    const finalPath = this.resolveKey(key);
    const stagingFile = path.join(this.stagingPath, `${Date.now()}-${randomSuffix()}.part`);
    const maxBytes = options.maxBytes;
    let sizeBytes = 0;
    let aborted = false;

    const limiter = new Transform({
      transform(chunk, encoding, callback) {
        sizeBytes += chunk.length;
        if (Number.isFinite(maxBytes) && sizeBytes > maxBytes) {
          callback(new KoiflyError(
            errorTypes.FILE_TOO_LARGE,
            'File exceeds the maximum allowed upload size.'
          ));
          return;
        }
        callback(null, chunk);
      }
    });

    try {
      await pipelineAsync(readable, limiter, fs.createWriteStream(stagingFile, { flags: 'wx' }));
    } catch (error) {
      await fs.promises.unlink(stagingFile).catch(() => {});
      throw error;
    }

    const abort = async () => {
      if (aborted) {
        return;
      }
      aborted = true;
      await fs.promises.unlink(stagingFile).catch(() => {});
    };

    return {
      sizeBytes,
      localPath: stagingFile,
      storageId: this.id,
      storageKey: key,
      commit: async () => {
        if (aborted) {
          throw new KoiflyError(errorTypes.MEDIA_STORAGE_ERROR);
        }
        await fs.promises.mkdir(path.dirname(finalPath), { recursive: true });
        await fs.promises.rename(stagingFile, finalPath);
        aborted = true; // eslint-disable-line require-atomic-updates
      },
      abort
    };
  }

  async stat(key) {
    await this.init();
    const filePath = this.resolveKey(key);
    try {
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) {
        return null;
      }
      return { size: stat.size, mtime: stat.mtime };
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  async createReadStream(key, options = {}) {
    await this.init();
    const filePath = this.resolveKey(key);
    return fs.createReadStream(filePath, options);
  }

  async delete(key) {
    await this.init();
    const filePath = this.resolveKey(key);
    try {
      await fs.promises.unlink(filePath);
      return true;
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  }
}
