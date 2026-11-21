import React from 'react';
import { Link } from 'react-router-dom';
import { arrayOf, bool, func, object, string } from 'prop-types';
import Distance from '../../utils/distance';
import MetricIcon from './metric-icon';
import Modal from '../common/modal';
import SectionTitle from '../common/section/section-title';

require('./flight-xc-analysis.less');


export default class FlightXcAnalysis extends React.Component {
  constructor() {
    super();
    this.state = {
      isExplanationOpen: false
    };

    this.handleExplanationOpen = this.handleExplanationOpen.bind(this);
    this.handleExplanationClose = this.handleExplanationClose.bind(this);
  }

  handleExplanationOpen() {
    this.setState({ isExplanationOpen: true });
  }

  handleExplanationClose() {
    this.setState({ isExplanationOpen: false });
  }

  formatDistance(distanceMeters) {
    if (distanceMeters === null || distanceMeters === undefined) {
      return '—';
    }
    return Distance.formatDistance(Distance.getDistanceInPilotUnits(distanceMeters));
  }

  formatClosure(profile) {
    if (!profile.category || profile.category === 'od') {
      return '—';
    }

    const distance = this.formatDistance(profile.closureMeters || 0);
    const percentage = profile.closureRatio
      ? ` (${(profile.closureRatio * 100).toFixed(1)}%)`
      : '';
    return distance + percentage;
  }

  formatScore(score) {
    if (score === null || score === undefined) {
      return '—';
    }
    return parseFloat(score).toFixed(2);
  }

  getSelectedProfile() {
    const profiles = this.props.profiles || [];
    return profiles.find(({ id }) => id === this.props.selectedProfileId) || profiles[0] || null;
  }

  getPenaltyMeters(profile) {
    if (profile.penaltyMeters !== null && profile.penaltyMeters !== undefined) {
      return profile.penaltyMeters;
    }
    if (!profile.category || profile.category === 'od') {
      return 0;
    }
    if (profile.id === 'ffvl' && profile.closureMeters <= 3000) {
      return 0;
    }
    if (profile.multiplier) {
      const scoringDistance = (profile.score / profile.multiplier) * 1000;
      return Math.max(0, Math.round(profile.distanceMeters - scoringDistance));
    }
    return 0;
  }

  getScoringDistanceMeters(profile) {
    if (profile.scoringDistanceMeters !== null && profile.scoringDistanceMeters !== undefined) {
      return profile.scoringDistanceMeters;
    }
    return Math.max(0, profile.distanceMeters - this.getPenaltyMeters(profile));
  }

  formatPercent(ratio) {
    if (ratio === null || ratio === undefined) {
      return '—';
    }
    return `${(ratio * 100).toFixed(1)}%`;
  }

  getClosureRuleText(profile) {
    if (profile.id === 'ffvl') {
      return 'Up to 3 km is accepted without penalty; up to 5% is accepted with the gap deducted.';
    }
    if (profile.id === 'xcontest' && profile.categoryName && profile.categoryName.indexOf('Closed') === 0) {
      return 'Closed triangle: the gap must be under 5% of the perimeter.';
    }
    if (profile.id === 'xcontest') {
      return 'The gap must be under 20% of the perimeter.';
    }
    return 'The gap must be under 20% of the perimeter.';
  }

  getExplanationText(profile, shortestRatio) {
    if (profile.category === 'od') {
      return 'The solver compared free distance, flat triangle and FAI triangle and kept the ' +
        'highest score. A triangle was either not allowed by this profile or scored lower.';
    }

    if (profile.category === 'fai') {
      return `The shortest leg is ${this.formatPercent(shortestRatio)} of the perimeter, so the ` +
        '28% FAI rule is met, and the closing gap is within the profile limit.';
    }

    if (profile.category === 'tri') {
      if (shortestRatio < 0.28) {
        return `This is a flat triangle: its shortest leg is ${this.formatPercent(shortestRatio)} ` +
          'of the perimeter, below the 28% FAI rule.';
      }
      return 'This is a flat triangle. An FAI triangle was either not eligible or scored lower ' +
        'for this track.';
    }

    return '';
  }

  renderExplanationModal() {
    const profile = this.getSelectedProfile();
    if (!profile) {
      return null;
    }

    if (!profile.category) {
      return (
        <Modal title={`${profile.name} calculation`} onClose={this.handleExplanationClose}>
          <div className='flight-xc-explanation'>
            <p>No XC route was found for this flight with this profile.</p>
            <Link to='/xc-rules' className='flight-xc-explanation-link' onClick={this.handleExplanationClose}>
              See all scoring rules
            </Link>
          </div>
        </Modal>
      );
    }

    const penaltyMeters = this.getPenaltyMeters(profile);
    const scoringDistanceMeters = this.getScoringDistanceMeters(profile);
    const legs = profile.legs || [];
    const shortestLeg = legs.length
      ? Math.min(...legs.map(leg => leg.distanceMeters))
      : null;
    const shortestRatio = (shortestLeg !== null && profile.distanceMeters)
      ? shortestLeg / profile.distanceMeters
      : null;
    const isTriangle = profile.category && profile.category !== 'od';
    const formula = isTriangle
      ? `(${this.formatDistance(profile.distanceMeters)} − ${this.formatDistance(penaltyMeters)}) × ${profile.multiplier} = ${this.formatScore(profile.score)}`
      : `${this.formatDistance(profile.distanceMeters)} × ${profile.multiplier} = ${this.formatScore(profile.score)}`;

    return (
      <Modal title={`${profile.name} calculation`} onClose={this.handleExplanationClose}>
        <div className='flight-xc-explanation'>
          <div className='flight-xc-explanation-summary'>
            <span>Category</span>
            <strong>{profile.categoryName || '—'}</strong>
            <span>Score</span>
            <strong>{this.formatScore(profile.score)}</strong>
          </div>

          <h4>Legs</h4>
          <div className='flight-xc-explanation-rows'>
            {legs.map((leg, index) => (
              <div key={`leg-${index}`}>
                <span>{leg.name}</span>
                <span>{this.formatDistance(leg.distanceMeters)}</span>
              </div>
            ))}
          </div>

          {isTriangle && (
            <div>
              <h4>Triangle</h4>
              <div className='flight-xc-explanation-rows'>
                <div>
                  <span>Perimeter</span>
                  <span>{this.formatDistance(profile.distanceMeters)}</span>
                </div>
                <div>
                  <span>Closing gap</span>
                  <span>
                    {this.formatDistance(profile.closureMeters)}
                    {profile.distanceMeters && profile.closureRatio !== null && profile.closureRatio !== undefined
                      ? ` (${this.formatPercent(profile.closureRatio)})`
                      : ''}
                  </span>
                </div>
                <div>
                  <span>Closing rule</span>
                  <span>{this.getClosureRuleText(profile)}</span>
                </div>
                <div>
                  <span>Closing penalty</span>
                  <span>{this.formatDistance(penaltyMeters)}</span>
                </div>
                <div>
                  <span>Scoring distance</span>
                  <span>{this.formatDistance(scoringDistanceMeters)}</span>
                </div>
                {shortestRatio !== null && (
                  <div>
                    <span>Shortest leg</span>
                    <span>
                      {this.formatDistance(shortestLeg)} ({this.formatPercent(shortestRatio)})
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <h4>Score</h4>
          <div className='flight-xc-formula'>{formula}</div>
          <p className='flight-xc-explanation-why'>
            {this.getExplanationText(profile, shortestRatio)}
          </p>

          {profile.warnings && profile.warnings.length > 0 && (
            <p className='flight-xc-explanation-note'>{profile.warnings.join(' ')}</p>
          )}

          <Link to='/xc-rules' className='flight-xc-explanation-link' onClick={this.handleExplanationClose}>
            See all scoring rules
          </Link>
        </div>
      </Modal>
    );
  }

  renderHeaderCell(className, iconName, label) {
    return (
      <span className={className}>
        <MetricIcon name={iconName} size='small'/>
        <span className='flight-xc-profile-header-label'>{label}</span>
      </span>
    );
  }

  renderSectionHeader() {
    const { profiles, isXcVisible, onToggleXcVisibility } = this.props;
    const hasProfiles = profiles && profiles.length;

    return (
      <div className='flight-xc-header'>
        <SectionTitle isSubtitle={true}>XC Score</SectionTitle>
        <div className='flight-xc-header-actions'>
          {hasProfiles && (
            <button
              type='button'
              className={'flight-xc-toggle' + (isXcVisible ? ' x-active' : '')}
              aria-pressed={isXcVisible}
              onClick={onToggleXcVisibility}
            >
              {isXcVisible ? 'Hide on map' : 'Show on map'}
            </button>
          )}
          {hasProfiles && (
            <button
              type='button'
              className='flight-xc-toggle'
              onClick={this.handleExplanationOpen}
            >
              Explain
            </button>
          )}
          <Link className='flight-xc-rules-link' to='/xc-rules'>Rules</Link>
        </div>
      </div>
    );
  }

  renderTableHeader() {
    return (
      <div className='flight-xc-profile flight-xc-profile-header'>
        {this.renderHeaderCell('flight-xc-profile-name', 'xcProfile', 'Profile')}
        {this.renderHeaderCell('flight-xc-profile-score', 'xcScore', 'Score')}
        {this.renderHeaderCell('flight-xc-profile-category', 'xcCategory', 'Category')}
        {this.renderHeaderCell('flight-xc-profile-distance', 'xcDistance', 'Distance')}
        {this.renderHeaderCell('flight-xc-profile-closure', 'xcClosure', 'Closure')}
      </div>
    );
  }

  renderProfiles() {
    return this.props.profiles.map(profile => {
      const isSelected = profile.id === this.props.selectedProfileId;
      const className = 'flight-xc-profile' + (isSelected ? ' x-selected' : '');

      return (
        <button
          key={profile.id}
          type='button'
          className={className}
          onClick={() => this.props.onSelectProfile(profile.id)}
        >
          <span className='flight-xc-profile-name'>{profile.name}</span>
          <span className='flight-xc-profile-score'>{this.formatScore(profile.score)}</span>
          <span className='flight-xc-profile-category'>{profile.categoryName || '—'}</span>
          <span className='flight-xc-profile-distance'>{this.formatDistance(profile.distanceMeters)}</span>
          <span className='flight-xc-profile-closure'>{this.formatClosure(profile)}</span>
        </button>
      );
    });
  }

  renderSelectedWarnings() {
    const profile = (this.props.profiles || [])
      .find(({ id }) => id === this.props.selectedProfileId);

    if (!profile || !profile.warnings || !profile.warnings.length) {
      return null;
    }

    return (
      <div className='flight-xc-warnings'>
        {profile.warnings.join(' ')}
      </div>
    );
  }

  render() {
    const { profiles, isLoading, error } = this.props;

    if (error) {
      return (
        <div className='flight-xc-analysis'>
          {this.renderSectionHeader()}
          <div className='flight-xc-message'>XC score is not available for this flight.</div>
        </div>
      );
    }

    if (isLoading || !profiles || !profiles.length) {
      return (
        <div className='flight-xc-analysis'>
          {this.renderSectionHeader()}
          <div className='flight-xc-message'>Calculating XC scores…</div>
        </div>
      );
    }

    return (
      <div className='flight-xc-analysis'>
        {this.renderSectionHeader()}
        <div className='flight-xc-profiles'>
          {this.renderTableHeader()}
          {this.renderProfiles()}
        </div>
        {this.renderSelectedWarnings()}
        {this.state.isExplanationOpen && this.renderExplanationModal()}
      </div>
    );
  }
}


FlightXcAnalysis.defaultProps = {
  error: null,
  isLoading: false,
  isXcVisible: true,
  profiles: null,
  selectedProfileId: null
};

FlightXcAnalysis.propTypes = {
  error: object,
  isLoading: bool,
  isXcVisible: bool,
  onSelectProfile: func.isRequired,
  onToggleXcVisibility: func.isRequired,
  profiles: arrayOf(object),
  selectedProfileId: string
};
