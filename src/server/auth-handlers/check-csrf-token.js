import generateToken from '../helpers/generate-token';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';

/**
 * Takes csrf token from request query (get) or payload (post),
 * compares it with the csrf token in cookie
 * if no match - sets new csrf token (in case the old one was expired)
 * and replies with 'invalid csrf token' error
 * if ok - pass control to route handler or next prerequisite
 * @param {Object} request
 * @param {Object} reply – Response toolkit.
 */
export default function checkCsrfToken(request, h) {
  let requestCsrfToken;
  const cookieCsrfToken = request.state.csrf;

  if (request.method === 'get') {
    requestCsrfToken = request.query.csrf;
  } else if (request.payload &&
    typeof request.payload === 'object' &&
    !Buffer.isBuffer(request.payload) &&
    typeof request.payload.csrf === 'string'
  ) {
    requestCsrfToken = request.payload.csrf;
  } else if (request.query && typeof request.query.csrf === 'string') {
    // Raw stream uploads cannot put csrf in a JSON payload.
    requestCsrfToken = request.query.csrf;
  }

  if (
    typeof cookieCsrfToken !== 'string' ||
    typeof requestCsrfToken !== 'string' ||
    cookieCsrfToken !== requestCsrfToken
  ) {
    const csrfToken = generateToken(10);
    const response = h.response({ error: new KoiflyError(errorTypes.INVALID_CSRF_TOKEN) });
    response.state('csrf', csrfToken);

    // A prerequisite value is normally passed on to the route handler, so the
    // error response must take over the lifecycle to stop the request here.
    return response.takeover();
  }

  return h.continue;
}
