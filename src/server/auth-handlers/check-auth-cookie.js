import BcryptPromise from '../../utils/bcrypt-promise';
import {
  SESSION_VERSION,
  shouldRenewSession,
  verifySessionToken
} from '../helpers/session-token';
import setAuthCookie from '../helpers/set-auth-cookie';
import { parseUiState } from '../../utils/ui-state';
import Pilot from '../../orm/models/pilots';


function finalizeAuth(request, pilot, renew) {
  const result = {
    isValid: true,
    credentials: {
      userId: pilot.id,
      uiState: parseUiState(pilot.get('uiState'))
    }
  };

  if (!renew) {
    return result;
  }
  return setAuthCookie(request, pilot.id, pilot.password).then(() => result);
}


/**
 * Validates a session cookie against the pilot's current password hash.
 * Legacy bcrypt cookies are accepted once and upgraded to the fast HMAC
 * format. Database errors reject so the auth scheme can return 503 instead of
 * logging the pilot out.
 * @param {object} request
 * @param {object} session
 * @returns {Promise.<object>}
 */
export default function checkAuthCookie(request, session) {
  const now = Date.now();
  if (!session ||
    !session.userId ||
    !session.expiryDate ||
    Number(session.expiryDate) < now
  ) {
    return Promise.resolve({ isValid: false, clearCookie: true });
  }

  const isLegacy = session.version !== SESSION_VERSION ||
    typeof session.token !== 'string';

  return Pilot
    .findByPk(session.userId, { attributes: ['id', 'password', 'uiState'] })
    .then(pilot => {
      if (!pilot || pilot.id !== session.userId) {
        return { isValid: false, clearCookie: true };
      }

      if (isLegacy) {
        if (typeof session.hash !== 'string') {
          return { isValid: false, clearCookie: true };
        }
        const secret = session.expiryDate.toString() + pilot.password;
        return BcryptPromise
          .compare(secret, session.hash)
          .then(() => finalizeAuth(request, pilot, true))
          .catch(() => ({ isValid: false, clearCookie: true }));
      }

      if (!verifySessionToken(session, pilot.password)) {
        return { isValid: false, clearCookie: true };
      }

      return finalizeAuth(request, pilot, shouldRenewSession(session, now));
    });
}
