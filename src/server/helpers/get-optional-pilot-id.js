/**
 * Returns the authenticated user's pilot id, or null for anonymous requests.
 * Supports both real Hapi auth credentials and lightweight test requests.
 * @param {object} request
 * @returns {number|null}
 */
export default function getOptionalPilotId(request) {
  if (request && request.auth && request.auth.isAuthenticated === false) {
    return null;
  }
  const credentials = request && request.auth && request.auth.credentials;
  if (!credentials || credentials.userId === undefined || credentials.userId === null) {
    return null;
  }
  return credentials.userId;
}
