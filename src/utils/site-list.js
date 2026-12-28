import Altitude from './altitude';
import FlightModel from '../models/flight';

export const DEFAULT_VISIBLE_SITE_COLUMN_KEYS = [
  'name',
  'location',
  'formattedAltitude',
  'launchType',
  'tags'
];


/**
 * Builds the row shape shared by the Sites list and Sites map views.
 * @param {Array<object>} items - site list items from SiteModel.getListOutput
 * @returns {Array<object>}
 */
export function buildSiteListRows(items) {
  const visitedSiteIds = new Set(
    FlightModel.getFlightsByPilot()
      .filter(flight => (
        flight.siteId !== null &&
        flight.siteId !== undefined &&
        flight.siteId !== 0 &&
        flight.siteId !== '0'
      ))
      .map(flight => String(flight.siteId))
  );

  return (items || []).map(site => (
    Object.assign({}, site, {
      formattedAltitude: Altitude.formatAltitudeShort(site.launchAltitude),
      launchType: site.launchType === 'winch' ? 'Winch' : 'Foot',
      flownByMe: visitedSiteIds.has(String(site.id)) ? 'Flown' : 'Not flown'
    })
  ));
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
      key: 'flownByMe',
      label: 'Flown by me',
      defaultSortingDirection: true,
      filter: { type: 'select' }
    },
    {
      key: 'tags',
      label: 'Tags',
      defaultSortingDirection: true,
      filter: { type: 'tags' }
    }
  ];
}
