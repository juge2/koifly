/* eslint-disable no-unused-expressions, no-undef, array-bracket-spacing */
'use strict';
import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import TagService from '../../src/services/tag-service';


describe('TagService', () => {
  const originalStore = dataService.store;

  const setStore = (pilot, sites, tagSuggestions) => {
    dataService.store = {
      pilot,
      sites: sites.reduce((map, site) => {
        map[site.id] = site;
        return map;
      }, {}),
      flights: {},
      gliders: {},
      tagSuggestions
    };
  };

  afterEach(() => {
    dataService.store = originalStore;
  });

  it('uses only the pilot own tags in personal scope', () => {
    setStore(
      { id: 2, tagScope: 'personal' },
      [
        { id: 1, pilotId: 2, tags: [ 'own-tag' ] },
        { id: 2, pilotId: 3, tags: [ 'other-tag' ] }
      ],
      { sites: [ 'global-tag' ] }
    );

    expect(TagService.getSuggestions('sites')).to.deep.equal([ 'own-tag' ]);
  });

  it('includes extra built-in suggestions in personal scope', () => {
    setStore(
      { id: 2, tagScope: 'personal' },
      [ { id: 1, pilotId: 2, tags: [ 'own-tag' ] } ],
      { sites: [ 'global-tag' ] }
    );

    expect(TagService.getSuggestions('sites', [ 'sled ride' ]))
      .to.deep.equal([ 'own-tag', 'sled ride' ]);
  });

  it('adds the shared pool in global scope', () => {
    setStore(
      { id: 2, tagScope: 'global' },
      [
        { id: 1, pilotId: 2, tags: [ 'own-tag' ] },
        { id: 2, pilotId: 3, tags: [ 'other-tag' ] }
      ],
      { sites: [ 'global-tag' ] }
    );

    expect(TagService.getSuggestions('sites')).to.deep.equal([ 'global-tag', 'own-tag' ]);
  });
});
