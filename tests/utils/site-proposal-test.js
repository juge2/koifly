/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import { addProposalAttribution } from '../../src/utils/site-proposal';


describe('addProposalAttribution', () => {
  it('sets the attribution when there are no remarks', () => {
    expect(addProposalAttribution('', 'OpenStreetMap')).to.equal('Imported from OpenStreetMap');
    expect(addProposalAttribution(null, 'ParaglidingEarth')).to.equal('Imported from ParaglidingEarth');
  });

  it('appends the attribution to existing remarks', () => {
    expect(addProposalAttribution('Nice launch', 'OpenStreetMap'))
      .to.equal('Nice launch\nImported from OpenStreetMap');
  });

  it('does not add the same attribution twice', () => {
    expect(addProposalAttribution('Nice launch\nImported from OpenStreetMap', 'OpenStreetMap'))
      .to.equal('Nice launch\nImported from OpenStreetMap');
  });

  it('trims surrounding whitespace from existing remarks', () => {
    expect(addProposalAttribution('  Nice launch  ', 'OpenStreetMap'))
      .to.equal('Nice launch\nImported from OpenStreetMap');
  });
});
