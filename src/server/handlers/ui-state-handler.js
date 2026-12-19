import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import normalizeError from '../../errors/normalize-error';
import Pilot from '../../orm/models/pilots';
import {
  isValidUiStateMode,
  mergeUiStateMode,
  parseUiState,
  validateUiStateForMode
} from '../../utils/ui-state';


/**
 * Saves the current pilot's UI customization state for one viewport mode
 * (desktop or mobile), preserving the other mode's saved state.
 * @param {object} request
 * @returns {Promise.<{uiState: object}|{error: object}>}
 */
export default function uiStateHandler(request) {
  const pilotId = request.auth.credentials.userId;
  const payload = request.payload || {};
  const mode = payload.mode;
  const state = payload.state;

  if (!isValidUiStateMode(mode)) {
    return Promise.resolve({ error: new KoiflyError(errorTypes.BAD_REQUEST) });
  }

  const stateError = validateUiStateForMode(state);
  if (stateError) {
    return Promise.resolve({ error: new KoiflyError(errorTypes.BAD_REQUEST, stateError) });
  }

  return Pilot
    .findByPk(pilotId)
    .then(pilot => {
      if (!pilot) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }

      const nextState = mergeUiStateMode(parseUiState(pilot.get('uiState')), mode, state);
      const nextError = validateUiStateForMode(nextState);
      if (nextError) {
        throw new KoiflyError(errorTypes.BAD_REQUEST, nextError);
      }

      return pilot
        .update({ uiState: nextState })
        .then(updatedPilot => ({
          uiState: parseUiState(updatedPilot.get('uiState')) || nextState
        }));
    })
    .catch(error => ({ error: normalizeError(error) }));
}
