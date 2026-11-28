import { enrichSiteProposals, getSiteProposals } from '../helpers/get-site-proposals';
import KoiflyError from '../../errors/error';
import errorTypes from '../../errors/error-types';

/**
 * Gets nearest site details from coordinates. Uses ParaglidingEarth with an
 * OpenStreetMap Overpass fallback.
 * @param {Object} request
 * @param {Object} reply
 * @return {Promise.<{status: string, siteName: string}>}
 */
function siteProposalHandler(request, h) {
  return getSiteProposals({
    lat: request.query.lat,
    lng: request.query.lng,
    dist: request.query.dist,
    distUnit: request.query.distUnit
  })
    .then(result => enrichSiteProposals(result.data))
    .catch(error => {
      return h.response({
        error: new KoiflyError(errorTypes.THIRD_PARTY_ERROR, error.message)
      });
    });
}

export default siteProposalHandler;
