import Altitude from './altitude';
import { normalizeTags } from './tags';

export const DEFAULT_VISIBLE_SITE_COLUMN_KEYS = [
  'name',
  'location',
  'formattedAltitude',
  'launchType',
  'tags'
];


function toCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count) || count < 0) {
    return 0;
  }
  return Math.floor(count);
}


/**
 * Builds the row shape shared by the Sites list and Sites map views.
 * @param {Array<object>} items - site list items from SiteModel.getListOutput
 * @returns {Array<object>}
 */
export function buildSiteListRows(items) {
  return (items || []).map(site => {
    const pilotNames = normalizeTags(site.pilotNames || []);
    return Object.assign({}, site, {
      formattedAltitude: Altitude.formatAltitudeShort(site.launchAltitude),
      launchType: site.launchType === 'winch' ? 'Winch' : 'Foot',
      pilotNames,
      pilots: pilotNames.join(', '),
      startCountAll: toCount(site.startCountAll),
      startCountMy: toCount(site.startCountMy)
    });
  });
}


/**
 * Column metadata required to apply the saved site-list filters on another view.
 * @returns {Array<object>}
 */
export function getSiteListFilterColumns() {
  return [
    {
      key: 'name',
      label: 'Name',
      defaultSortingDirection: true,
      filter: { type: 'select' }
    },
    {
      key: 'location',
      label: 'Location',
      defaultSortingDirection: true,
      filter: { type: 'select' }
    },
    {
      key: 'formattedAltitude',
      label: 'Altitude',
      defaultSortingDirection: false,
      sortingKey: 'launchAltitude',
      filter: { type: 'range' }
    },
    {
      key: 'launchType',
      label: 'Launch',
      defaultSortingDirection: true,
      filter: { type: 'select' }
    },
    {
      key: 'pilots',
      label: 'Pilots',
      defaultSortingDirection: true,
      filter: { type: 'tags', dataKey: 'pilotNames' }
    },
    {
      key: 'startCountAll',
      label: 'Start count (all)',
      defaultSortingDirection: false,
      filter: { type: 'range' }
    },
    {
      key: 'startCountMy',
      label: 'Start count (my)',
      defaultSortingDirection: false,
      filter: { type: 'range' }
    },
    {
      key: 'tags',
      label: 'Tags',
      defaultSortingDirection: true,
      filter: { type: 'tags' }
    }
  ];
}
