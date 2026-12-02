/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import { filterBySearch, matchesSearch } from '../../src/utils/search';


describe('matchesSearch', () => {
  it('matches everything for an empty query', () => {
    expect(matchesSearch('Any value', '')).to.be.true;
    expect(matchesSearch('Any value', '   ')).to.be.true;
  });

  it('matches case-insensitively', () => {
    expect(matchesSearch('Airfield Stapelburg', 'airfield')).to.be.true;
    expect(matchesSearch('Airfield Stapelburg', 'STAPEL')).to.be.true;
  });

  it('matches accents and umlauts without typing them', () => {
    expect(matchesSearch('Amisbühl', 'amisbuhl')).to.be.true;
    expect(matchesSearch('Saint-Hilaire', 'saint hilaire')).to.be.true;
  });

  it('matches non-contiguous characters in order', () => {
    expect(matchesSearch('Airfield Stapelburg', 'astp')).to.be.true;
    expect(matchesSearch('Airfield Stapelburg', 'gbl')).to.be.false;
  });

  it('does not match unrelated text', () => {
    expect(matchesSearch('Despegue Alto Hospicio', 'zzz')).to.be.false;
  });
});

describe('filterBySearch', () => {
  const sites = [
    'Airfield Stapelburg',
    'Altes Lager',
    'Amisbühl',
    'le Chalvet (Saint Andre les Alpes)'
  ];

  it('returns the full list for an empty query', () => {
    expect(filterBySearch(sites, '')).to.deep.equal(sites);
  });

  it('prefers substring matches over broader fuzzy matches', () => {
    // "le Chalvet (Saint Andre les Alpes)" also contains s-t-a-p in order,
    // but only "Airfield Stapelburg" contains the contiguous "stap".
    expect(filterBySearch(sites, 'stap')).to.deep.equal([ 'Airfield Stapelburg' ]);
  });

  it('falls back to fuzzy matching when no substring matches', () => {
    expect(filterBySearch(sites, 'astp')).to.include('Airfield Stapelburg');
  });

  it('supports a custom text extractor', () => {
    const items = [
      { id: 1, name: 'Alpha' },
      { id: 2, name: 'Beta' }
    ];
    expect(filterBySearch(items, 'bet', item => item.name)).to.deep.equal([ items[1] ]);
  });
});
