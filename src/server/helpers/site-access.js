import Sequelize from 'sequelize';


/**
 * @param {object} site
 * @returns {boolean}
 */
export function isSitePublic(site) {
  return !site || !site.visibility || site.visibility === 'public';
}


/**
 * Public sites are visible to all registered pilots; private sites only to
 * their creator/owner.
 * @param {object} site
 * @param {number} pilotId
 * @returns {boolean}
 */
export function canViewSite(site, pilotId) {
  if (!site || site.see === false) {
    return false;
  }
  if (isSitePublic(site)) {
    return true;
  }
  return Number(site.pilotId) === Number(pilotId);
}


/**
 * Public sites can be edited by any registered pilot; private sites only by
 * their owner.
 * @param {object} site
 * @param {number} pilotId
 * @returns {boolean}
 */
export function canEditSite(site, pilotId) {
  return canViewSite(site, pilotId);
}


/**
 * Public sites can be deleted by any registered pilot; private sites only by
 * their owner.
 * @param {object} site
 * @param {number} pilotId
 * @returns {boolean}
 */
export function canDeleteSite(site, pilotId) {
  return canViewSite(site, pilotId);
}


/**
 * Sequelize where clause for sites visible to a pilot.
 * @param {number} pilotId
 * @returns {object}
 */
export function getVisibleSiteWhere(pilotId) {
  return {
    [Sequelize.Op.or]: [
      { visibility: 'public' },
      { pilotId }
    ]
  };
}
