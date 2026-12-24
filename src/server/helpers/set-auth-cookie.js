import { createSessionCookie } from './session-token';


/**
 * Creates a fast HMAC-signed session cookie tied to the current password hash
 * and stores it on the request.
 * @param {object} request
 * @param {number} userId
 * @param {string} passwordHash
 * @returns {Promise.<object>} - session cookie payload
 */
export default function setAuthCookie(request, userId, passwordHash) {
  const cookie = createSessionCookie(userId, passwordHash);
  request.cookieAuth.set(cookie);
  return Promise.resolve(cookie);
}
