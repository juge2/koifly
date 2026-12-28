import { createClientIpResolver } from './helpers/client-ip';
import { RateLimiter, createRateLimitGuard } from './helpers/rate-limiter';


const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

// Fixed-window limits. Keep these generous for normal use while still
// bounding auth attacks, mail flooding and expensive route abuse.
export const RATE_LIMIT_POLICIES = {
  api: { windowMs: 5 * MINUTE_MS, max: 1200 },
  loginIp: { windowMs: 10 * MINUTE_MS, max: 20 },
  loginAccount: { windowMs: 15 * MINUTE_MS, max: 10 },
  signupIp: { windowMs: HOUR_MS, max: 10 },
  authMailIp: { windowMs: 15 * MINUTE_MS, max: 10 },
  authMailCooldown: { windowMs: MINUTE_MS, max: 1 },
  verifyEmailIp: { windowMs: 15 * MINUTE_MS, max: 20 },
  verifyEmailAccount: { windowMs: 15 * MINUTE_MS, max: 10 },
  changePasswordUser: { windowMs: 15 * MINUTE_MS, max: 10 },
  resetPasswordIp: { windowMs: 15 * MINUTE_MS, max: 20 },
  resetPasswordAccount: { windowMs: 15 * MINUTE_MS, max: 10 },
  dataSaveUser: { windowMs: MINUTE_MS, max: 120 },
  importUser: { windowMs: 15 * MINUTE_MS, max: 5 },
  mediaUploadUser: { windowMs: 15 * MINUTE_MS, max: 60 },
  externalMetadataUser: { windowMs: 15 * MINUTE_MS, max: 30 },
  thirdPartyIp: { windowMs: 15 * MINUTE_MS, max: 120 },
  thirdPartyUser: { windowMs: 15 * MINUTE_MS, max: 60 },
  publicFlightIp: { windowMs: 15 * MINUTE_MS, max: 600 },
  xcUser: { windowMs: 15 * MINUTE_MS, max: 60 },
  terrainUser: { windowMs: 15 * MINUTE_MS, max: 240 }
};


function getUserId(request) {
  const credentials = request.auth && request.auth.credentials;
  return credentials && credentials.userId !== undefined ? credentials.userId : 'anonymous';
}


function getEmailAddress(request) {
  const email = request.payload && typeof request.payload.email === 'string'
    ? request.payload.email.trim().toLowerCase()
    : '';
  return email.slice(0, 254) || 'empty';
}


function getPilotId(request, source) {
  const value = source && source.pilotId;
  return value === undefined || value === null ? 'missing' : String(value).slice(0, 64);
}


/**
 * Builds the route prerequisites and global API prerequisite.
 * @param {object} [options]
 * @param {Array<string>} [options.trustedProxies]
 * @param {object} [options.policies] - per-policy overrides ({ max, windowMs })
 * @returns {object}
 */
export function createRateLimits({ trustedProxies = [], policies = {} } = {}) {
  const resolveClientIp = createClientIpResolver(trustedProxies);

  const makeLimiter = name => {
    const policy = Object.assign({}, RATE_LIMIT_POLICIES[name], policies[name] || {});
    return new RateLimiter(policy);
  };

  const guard = (name, key) => createRateLimitGuard({
    limiter: makeLimiter(name),
    key
  });

  const apiGuard = guard('api', request => `ip:${resolveClientIp(request)}`);
  const ipKey = request => `ip:${resolveClientIp(request)}`;
  const userKey = request => `user:${getUserId(request)}`;
  const userOrIpKey = request => (
    request.auth && request.auth.isAuthenticated ? userKey(request) : ipKey(request)
  );
  const emailKey = request => `email:${getEmailAddress(request)}`;

  const guards = {
    // Applies to all /api/* requests before authentication.
    apiPre(request, h) {
      if (!request.path.startsWith('/api/')) {
        return h.continue;
      }
      return apiGuard(request, h);
    },

    loginIp: guard('loginIp', ipKey),
    loginAccount: guard('loginAccount', emailKey),
    signupIp: guard('signupIp', ipKey),
    authMailIp: guard('authMailIp', ipKey),
    authMailCooldown: guard('authMailCooldown', emailKey),
    verifyEmailIp: guard('verifyEmailIp', ipKey),
    verifyEmailAccount: guard('verifyEmailAccount', request => (
      `pilot:${getPilotId(request, request.params)}`
    )),
    changePasswordUser: guard('changePasswordUser', userKey),
    resetPasswordIp: guard('resetPasswordIp', ipKey),
    resetPasswordAccount: guard('resetPasswordAccount', request => (
      `pilot:${getPilotId(request, request.payload)}`
    )),
    resendAuthTokenUser: guard('authMailCooldown', userKey),
    dataSaveUser: guard('dataSaveUser', userKey),
    importUser: guard('importUser', userKey),
    mediaUploadUser: guard('mediaUploadUser', userKey),
    externalMetadataUser: guard('externalMetadataUser', userKey),
    thirdPartyIp: guard('thirdPartyIp', ipKey),
    thirdPartyUser: guard('thirdPartyUser', userKey),
    publicFlightIp: guard('publicFlightIp', ipKey),
    xcUser: guard('xcUser', userOrIpKey),
    terrainUser: guard('terrainUser', userOrIpKey)
  };

  return guards;
}
