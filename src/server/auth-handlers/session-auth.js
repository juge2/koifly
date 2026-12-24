import Boom from '@hapi/boom';
import checkAuthCookie from './check-auth-cookie';


export const SESSION_COOKIE_NAME = 'koifly';


export class CookieAuth {
  constructor() {
    this.toolkit = null;
  }

  setToolkit(toolkit) {
    this.toolkit = toolkit;
  }

  set(session) {
    if (!this.toolkit) {
      throw new Error('Session cookie toolkit is not available yet');
    }
    this.toolkit.state(SESSION_COOKIE_NAME, session);
  }

  clear() {
    if (this.toolkit) {
      this.toolkit.unstate(SESSION_COOKIE_NAME);
    }
  }
}


/**
 * Session authentication scheme backed by HMAC session cookies. Temporary
 * database errors surface as 503 instead of logging users out.
 * @returns {object}
 */
export function createSessionScheme() {
  return {
    async authenticate(request, h) {
      const session = request.state[SESSION_COOKIE_NAME];
      if (!session) {
        return h.unauthenticated(Boom.unauthorized(null, 'Session'));
      }

      let result;
      try {
        result = await checkAuthCookie(request, session);
      } catch (error) {
        request.log(['auth', 'error'], error);
        throw Boom.serverUnavailable('Authentication service is temporarily unavailable.');
      }

      if (!result || !result.isValid) {
        if (result && result.clearCookie) {
          h.unstate(SESSION_COOKIE_NAME);
        }
        return h.unauthenticated(Boom.unauthorized('Invalid session', 'Session'));
      }

      return h.authenticated({
        credentials: result.credentials,
        artifacts: session
      });
    }
  };
}
