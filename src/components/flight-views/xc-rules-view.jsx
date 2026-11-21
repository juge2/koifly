import React from 'react';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import Section from '../common/section/section';
import SectionTitle from '../common/section/section-title';
import View from '../common/view';
import navigationService from '../../services/navigation-service';

require('./xc-rules-view.less');


export default class XcRulesView extends React.Component {
  handleStoreModified() {
    // This page is static; the store only drives the shared header/nav.
  }

  renderRuleTable() {
    return (
      <div className='xc-rules-table-wrapper'>
        <table className='xc-rules-table'>
          <thead>
            <tr>
              <th>Rule</th>
              <th>XContest World</th>
              <th>DHV-XC</th>
              <th>OLC-PHG</th>
              <th>FFVL CFD</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Free distance</td>
              <td>×1.00</td>
              <td>×1.50</td>
              <td>×1.50</td>
              <td>×1.00</td>
            </tr>
            <tr>
              <td>Flat triangle</td>
              <td>×1.20</td>
              <td>×1.75</td>
              <td>×1.75</td>
              <td>×1.20</td>
            </tr>
            <tr>
              <td>FAI triangle</td>
              <td>×1.40</td>
              <td>×2.00</td>
              <td>×2.00</td>
              <td>×1.40</td>
            </tr>
            <tr>
              <td>Closed flat triangle</td>
              <td>×1.40 (&lt;5% gap)</td>
              <td>—</td>
              <td>—</td>
              <td>—</td>
            </tr>
            <tr>
              <td>Closed FAI triangle</td>
              <td>×1.60 (&lt;5% gap)</td>
              <td>—</td>
              <td>—</td>
              <td>—</td>
            </tr>
            <tr>
              <td>Closing gap allowed</td>
              <td>20% of perimeter</td>
              <td>20% of perimeter</td>
              <td>20% of perimeter</td>
              <td>3 km or 5% of perimeter</td>
            </tr>
            <tr>
              <td>FAI shortest leg</td>
              <td>≥28% of perimeter</td>
              <td>≥28% of perimeter</td>
              <td>≥28% of perimeter</td>
              <td>≥28% of perimeter</td>
            </tr>
            <tr>
              <td>Minimum score</td>
              <td>—</td>
              <td>—</td>
              <td>—</td>
              <td>15 points</td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  render() {
    return (
      <View onStoreModified={this.handleStoreModified}>
        <MobileTopMenu
          leftButtonCaption='Back'
          header='XC scoring'
          onLeftClick={() => navigationService.goBack()}
        />
        <NavigationMenu currentView='flights'/>

        <Section>
          <div className='xc-rules'>
            <SectionTitle>XC scoring rules</SectionTitle>

            <p>
              All profiles use the same recorded track and choose the best start, finish and up to
              three turnpoints. The solver compares free distance, flat triangle and FAI triangle,
              then keeps the category with the highest score.
            </p>

            <SectionTitle isSubtitle={true}>Profiles</SectionTitle>
            {this.renderRuleTable()}

            <SectionTitle isSubtitle={true}>How a score is calculated</SectionTitle>
            <div className='xc-rules-block'>
              <h3>Free distance</h3>
              <p>
                The distance is the sum of the legs start → TP1 → TP2 → TP3 → finish. It is
                multiplied by the profile&apos;s free-distance multiplier.
              </p>

              <h3>Triangles</h3>
              <p>
                A triangle uses three turnpoints and scores the perimeter TP1 → TP2 → TP3 → TP1.
                The start and finish points are the points where the track enters and leaves the
                triangle. The gap between finish and start is the closing gap.
              </p>
              <p>
                XContest, DHV-XC and OLC-PHG deduct the closing gap from the perimeter before
                applying the multiplier. FFVL accepts up to 3 km of closure without a deduction;
                above that it accepts up to 5% with the gap deducted.
              </p>

              <h3>FAI triangle</h3>
              <p>
                An FAI triangle has the same geometry as a flat triangle, but every leg must be at
                least 28% of the perimeter. If the shortest leg is smaller, the triangle cannot be
                scored as FAI.
              </p>

              <h3>Closure and category names</h3>
              <p>
                XContest calls the 20% closure category <strong>Free Triangle</strong>. DHV-XC and
                OLC-PHG call it <strong>Flat Triangle</strong>. FFVL calls its flat category
                <strong> Triangle plat</strong>. XContest also has closed categories with a 5%
                gap and higher multipliers.
              </p>

              <h3>Tow launches</h3>
              <p>
                For winch launches, scoring starts at the tow release point. The tow itself is not
                part of the XC distance.
              </p>
            </div>

            <SectionTitle isSubtitle={true}>Why profiles can disagree</SectionTitle>
            <div className='xc-rules-block'>
              <p>
                A 3.06 km FAI triangle with a 0.92 km closing gap is accepted by FFVL because the
                gap is below 3 km. XContest, DHV-XC and OLC-PHG cannot use it because 0.92 km is
                more than 20% of 3.06 km, so they score free distance instead.
              </p>
              <p>
                A 2.49 km flat triangle with a 0.44 km closing gap is accepted by all profiles.
                XContest, DHV-XC and OLC-PHG deduct the 0.44 km before applying their multiplier.
                FFVL does not deduct it because the gap is below 3 km, so the same triangle can
                produce a relatively higher FFVL score.
              </p>
              <p>
                The winning category can therefore differ between profiles even though the route
                comes from the same flight track.
              </p>
            </div>

            <button
              type='button'
              className='xc-rules-back'
              onClick={() => navigationService.goBack()}
            >
              Back
            </button>
          </div>
        </Section>

        <NavigationMenu isMobile={true} currentView='flights'/>
      </View>
    );
  }
}
