import Sequelize from 'sequelize';
import Flight from '../../orm/models/flights';
import Glider from '../../orm/models/gliders';
import Pilot from '../../orm/models/pilots';
import Site from '../../orm/models/sites';
import { normalizeTags, parseTags } from '../../utils/tags';


const EMPTY_SUGGESTIONS = { flights: [], sites: [], gliders: [] };

let cache = null;

/**
 * @param {Array<object>} records
 * @returns {Array<string>}
 */
function collectTags(records) {
  return normalizeTags(records.reduce((all, record) => all.concat(parseTags(record.tags)), []))
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

/**
 * Clears the cached global suggestion pools after tags or the pilot tag scope
 * changed.
 */
export function invalidateTagSuggestions() {
  cache = null;
}

/**
 * Returns the shared pools of tags used by pilots with global tag scope.
 * The pools are cached until data that can change them is saved.
 * @returns {Promise<{flights: string[], sites: string[], gliders: string[]}>}
 */
export default function getTagSuggestions() {
  if (cache) {
    return Promise.resolve(cache);
  }

  return Pilot
    .findAll({
      where: { tagScope: 'global' },
      attributes: [ 'id' ],
      raw: true
    })
    .then(pilots => {
      const pilotIds = pilots.map(pilot => pilot.id);
      if (!pilotIds.length) {
        cache = EMPTY_SUGGESTIONS;
        return cache;
      }

      const where = {
        pilotId: { [Sequelize.Op.in]: pilotIds },
        see: true
      };

      return Promise.all([
        Flight.findAll({ where, attributes: [ 'tags' ], raw: true }),
        Site.findAll({ where, attributes: [ 'tags' ], raw: true }),
        Glider.findAll({ where, attributes: [ 'tags' ], raw: true })
      ]).then(([flights, sites, gliders]) => {
        cache = {
          flights: collectTags(flights),
          sites: collectTags(sites),
          gliders: collectTags(gliders)
        };
        return cache;
      });
    });
}
