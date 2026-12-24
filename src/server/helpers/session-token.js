import crypto from 'crypto';
import secrets from '../../secrets';


export const SESSION_VERSION = 2;
export const SESSION_RENEW_INTERVAL_MS = Math.min(
  24 * 60 * 60 * 1000,
  Math.floor(secrets.cookieLifeTime / 2)
);


function buildTokenPayload(session, passwordHash) {
  return `${SESSION_VERSION}:${session.userId}:${session.expiryDate}:${passwordHash}`;
}


/**
 * @param {object} session - { userId, expiryDate }
 * @param {string} passwordHash - current bcrypt password hash
 * @param {string} [secret]
 * @returns {string} - hex HMAC-SHA256 session token
 */
export function createSessionToken(session, passwordHash, secret = secrets.cookiePassword) {
  return crypto
    .createHmac('sha256', secret)
    .update(buildTokenPayload(session, passwordHash))
    .digest('hex');
}


/**
 * Verifies a v2 HMAC session token in constant time.
 * @param {object} session
 * @param {string} passwordHash
 * @param {string} [secret]
 * @returns {boolean}
 */
export function verifySessionToken(session, passwordHash, secret = secrets.cookiePassword) {
  if (!session ||
    session.version !== SESSION_VERSION ||
    typeof session.token !== 'string'
  ) {
    return false;
  }

  const expected = createSessionToken(session, passwordHash, secret);
  const providedBuffer = Buffer.from(session.token, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');

  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}


/**
 * @param {number} userId
 * @param {string} passwordHash
 * @param {object} [options]
 * @param {number} [options.now]
 * @param {number} [options.lifetime]
 * @returns {object} - session cookie payload
 */
export function createSessionCookie(userId, passwordHash, {
  now = Date.now(),
  lifetime = secrets.cookieLifeTime
} = {}) {
  const expiryDate = now + lifetime;
  const session = {
    userId,
    expiryDate,
    version: SESSION_VERSION
  };
  session.token = createSessionToken(session, passwordHash);
  return session;
}


/**
 * Rolling cookies are renewed at most once per day (or half the lifetime for
 * shorter sessions), keeping the check off the hot request path otherwise.
 * @param {object} session
 * @param {number} [now]
 * @returns {boolean}
 */
export function shouldRenewSession(session, now = Date.now()) {
  const remaining = Number(session.expiryDate) - now;
  if (!Number.isFinite(remaining)) {
    return true;
  }
  return remaining <= secrets.cookieLifeTime - SESSION_RENEW_INTERVAL_MS;
}
