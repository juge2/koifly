import BcryptPromise from '../../utils/bcrypt-promise';
import generateToken from './generate-token';


export const ACCESS_TOKEN_SELECTOR_LENGTH = 16;
export const ACCESS_TOKEN_VERIFIER_LENGTH = 32;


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
 * Generates a URL-safe selector and verifier pair plus the hash stored in DB.
 * @returns {Promise.<{selector: string, verifier: string, tokenHash: string}>}
 */
export async function createAccessToken() {
  const selector = generateToken(ACCESS_TOKEN_SELECTOR_LENGTH);
  const verifier = generateToken(ACCESS_TOKEN_VERIFIER_LENGTH);
  const tokenHash = await hashAccessToken(verifier);
  return { selector, verifier, tokenHash };
}
