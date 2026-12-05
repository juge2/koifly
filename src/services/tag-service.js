import dataService from './data-service';
import { normalizeTags, parseTags } from '../utils/tags';


const TagService = {
  /**
   * @param {string} storeKey - 'flights', 'sites' or 'gliders'
   * @returns {Array<string>} - tags used on the current pilot's own records
   */
  getOwnTags(storeKey) {
    const store = dataService.store || {};
    const records = Object.values(store[storeKey] || {});
    const pilotId = store.pilot && store.pilot.id;

    return normalizeTags(records.reduce((tags, record) => {
      return (record.pilotId === pilotId) ? tags.concat(parseTags(record.tags)) : tags;
    }, []));
  },

  /**
   * Returns the tag suggestions for the current pilot. Personal scope only
   * uses the pilot's own tags; global scope also includes the shared pool.
   * @param {string} storeKey
   * @param {Array<string>} [extraTags] - tags always offered (e.g. built-ins)
   * @returns {Array<string>}
   */
  getSuggestions(storeKey, extraTags = []) {
    const store = dataService.store || {};
    const ownTags = this.getOwnTags(storeKey).concat(extraTags);
    const isGlobal = !store.pilot || store.pilot.tagScope !== 'personal';

    if (!isGlobal) {
      return normalizeTags(ownTags)
        .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    }

    const sharedTags = (store.tagSuggestions && store.tagSuggestions[storeKey]) || [];
    return normalizeTags(ownTags.concat(sharedTags))
      .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }
};


export default TagService;
