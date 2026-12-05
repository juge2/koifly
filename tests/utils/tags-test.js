/* eslint-disable no-unused-expressions, no-undef, array-bracket-spacing */
'use strict';
import { expect } from 'chai';
import {
  MAX_TAGS,
  MAX_TAG_LENGTH,
  formatTags,
  normalizeTags,
  parseTags,
  validateTags
} from '../../src/utils/tags';


describe('tag helpers', () => {
  it('parses arrays, json strings and delimited strings', () => {
    expect(parseTags([ 'a', 'b' ])).to.deep.equal([ 'a', 'b' ]);
    expect(parseTags('["a","b"]')).to.deep.equal([ 'a', 'b' ]);
    expect(parseTags('a; b, c')).to.deep.equal([ 'a', ' b', ' c' ]);
    expect(parseTags(null)).to.deep.equal([]);
  });

  it('trims, collapses whitespace and removes case-insensitive duplicates', () => {
    expect(normalizeTags([ ' Coastal ', 'coastal', 'Holiday', '  ' ]))
      .to.deep.equal([ 'Coastal', 'Holiday' ]);
    expect(normalizeTags('coastal; Coastal; vol   biv'))
      .to.deep.equal([ 'coastal', 'vol biv' ]);
  });

  it('formats tags for display', () => {
    expect(formatTags([ 'coastal', 'holiday' ])).to.equal('coastal, holiday');
    expect(formatTags([])).to.equal('');
  });

  it('limits tag count and length', () => {
    expect(validateTags([])).to.equal(null);
    const manyTags = Array.from({ length: MAX_TAGS + 1 }, (value, index) => `tag${index}`);
    expect(validateTags(manyTags)).to.contain('cannot have more than');
    expect(validateTags([ 'x'.repeat(MAX_TAG_LENGTH + 1) ])).to.contain('at most');
  });
});
