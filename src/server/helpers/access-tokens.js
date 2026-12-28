import crypto from 'crypto';
import BcryptPromise from '../../utils/bcrypt-promise';
import generateToken from './generate-token';

const secrets = require('../../secrets');


export const ACCESS_TOKEN_SELECTOR_LENGTH = 16;
export const ACCESS_TOKEN_VERIFIER_LENGTH = 32;

const ENCRYPTION_KEY = crypto
  .createHash('sha256')
  .update(String(secrets.cookiePassword || ''))
  .digest();


/**
 * Hashes a verifier/token value for storage. Only hashes are persisted for
 * public share links and group invitation links.
 * @param {string} token
 * @returns {Promise.<string>}
 */
export function hashAccessToken(token) {
  return BcryptPromise.hash(token);
}


/**
 * Checks a verifier/token value against its stored hash.
 * @param {string|null|undefined} token
 * @param {string|null|undefined} tokenHash
 * @returns {Promise.<boolean>}
 */
export function verifyAccessToken(token, tokenHash) {
  if (!token || !tokenHash) {
    return Promise.resolve(false);
  }
  return BcryptPromise.compare(token, tokenHash)
    .then(() => true)
    .catch(() => false);
}


/**
 * Encrypts a verifier for storage so an admin can see an existing reusable
 * invite link again without storing it in plain text.
 * @param {string} token
 * @returns {string|null}
 */
export function encryptAccessToken(token) {
  if (!token) {
    return null;
  }
  try {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
    const encrypted = Buffer.concat([
      cipher.update(String(token), 'utf8'),
      cipher.final()
    ]);
    const tag = cipher.getAuthTag();
    return [
      iv.toString('base64'),
      tag.toString('base64'),
      encrypted.toString('base64')
    ].join('.');
  } catch (error) {
    return null;
  }
}


/**
 * Decrypts a stored encrypted verifier.
 * @param {string|null|undefined} value
 * @returns {string|null}
 */
export function decryptAccessToken(value) {
  if (!value) {
    return null;
  }
  try {
    const parts = String(value).split('.');
    if (parts.length !== 3) {
      return null;
    }
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const encrypted = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch (error) {
    return null;
  }
}


/**
 * Generates a URL-safe selector and verifier pair plus the hash stored in DB.
 * @returns {Promise.<{selector: string, verifier: string, tokenHash: string}>}
 */
export async function createAccessToken() {
  const selector = generateToken(ACCESS_TOKEN_SELECTOR_LENGTH);
  const verifier = generateToken(ACCESS_TOKEN_VERIFIER_LENGTH);
  const tokenHash = await hashAccessToken(verifier);
  return { selector, verifier, tokenHash };
}
