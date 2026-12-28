import React from 'react';
import { bool, shape, string } from 'prop-types';
import ErrorBox from '../common/notice/error-box';
import FlightModel from '../../models/flight';
import FlightView from './flight-view';
import publicFlightService from '../../services/public-flight-service';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';


export default class PublicFlightPage extends React.Component {
  constructor() {
    super();
    this.state = {
      item: null,
      loadingError: null,
      isLoading: true
    };
  }

  componentDidMount() {
    this.loadFlight();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.match.params.id !== this.props.match.params.id) {
      this.loadFlight();
    }
  }

  loadFlight() {
    const flightId = this.props.match.params.id;
    this.setState({ isLoading: true, loadingError: null });
    publicFlightService.fetchFlight(flightId)
      .then(payload => {
        const item = FlightModel.getSharedItemOutput(payload);
        this.setState({
          item,
          isLoading: false,
          loadingError: null
        });
      })
      .catch(error => {
        this.setState({
          isLoading: false,
          loadingError: error,
          item: null
        });
      });
  }

  render() {
    if (this.state.isLoading) {
      return (
        <Section>
          <SectionLoader/>
        </Section>
      );
    }

    if (this.state.loadingError) {
      const isNotFound = this.state.loadingError.type === 'recordNotFound';
      const message = isNotFound
        ? 'This flight is not available.'
        : (this.state.loadingError.message || 'Could not load this flight.');
      return (
        <Section>
          <ErrorBox
            error={{ type: isNotFound ? 'recordNotFound' : 'error', message }}
            onTryAgain={isNotFound ? null : this.loadFlight}
          />
        </Section>
      );
    }

    if (!this.state.item) {
      return null;
    }

    return (
      <FlightView
        key={this.state.item.id}
        match={this.props.match}
        isPublicMode={true}
        publicItem={this.state.item}
        isNavigationEnabled={this.props.isNavigationEnabled}
      />
    );
  }
}


PublicFlightPage.defaultProps = {
  isNavigationEnabled: false
};

PublicFlightPage.propTypes = {
  match: shape({
    params: shape({
      id: string.isRequired
    }).isRequired
  }).isRequired,
  isNavigationEnabled: bool
};
