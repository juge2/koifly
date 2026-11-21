import { scoringRules } from 'igc-xc-score';


/**
 * Clones a list of scoring rules and applies per-rule overrides.
 * The scoring functions are kept as is, only multipliers, names and closure
 * options are changed for the derived profiles.
 * @param {object[]} rules
 * @param {object[]} overrides
 * @returns {object[]}
 */
function cloneRules(rules, overrides) {
  return rules.map((rule, index) => Object.assign({}, rule, overrides[index] || {}));
}

// DHV-XC and the standard OLC-PHG use the XContest geometry with higher
// multipliers. The closed-triangle categories with the extra 5% bonus do not
// exist in these competitions, so only the first three XContest rules are kept.
const triangleOverrides = [
  { name: 'Free Flight', multiplier: 1.5 },
  { name: 'Flat Triangle', multiplier: 1.75 },
  { name: 'FAI Triangle', multiplier: 2 }
];

const dhvRules = cloneRules(scoringRules.XContest.slice(0, 3), triangleOverrides);
const olcRules = cloneRules(scoringRules.XContest.slice(0, 3), triangleOverrides);


/**
 * Scoring profiles available in the flight detail view.
 * `rules` is passed directly to the igc-xc-score solver.
 */
const profiles = [
  {
    id: 'xcontest',
    name: 'XContest World',
    rules: scoringRules.XContest
  },
  {
    id: 'dhvxc',
    name: 'DHV-XC',
    rules: dhvRules
  },
  {
    id: 'olcphg',
    name: 'OLC-PHG',
    rules: olcRules
  },
  {
    id: 'ffvl',
    name: 'FFVL CFD',
    rules: scoringRules.FFVL,
    minimumScore: 15
  }
];


export default profiles;
