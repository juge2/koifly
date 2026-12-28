import React from 'react';
import { shape, string } from 'prop-types';
import dataService from '../../services/data-service';
import dataServiceConstants from '../../constants/data-service-constants';
import FlightView from './flight-view';
import PublicFlightPage from './public-flight-page';
import PubSub from '../../utils/pubsub';
import SectionLoader from '../common/section/section-loader';


export default class FlightRoute extends React.Component {
  constructor() {
    super();
    this.state = {
      authChecked: false,
      isLoggedIn: false
    };
    this.handleStoreModified = this.handleStoreModified.bind(this);
  }

  componentDidMount() {
    PubSub.on(dataServiceConstants.STORE_MODIFIED_EVENT, this.handleStoreModified, this);
    this.checkAuth();
  }

  componentWillUnmount() {
    PubSub.removeListener(dataServiceConstants.STORE_MODIFIED_EVENT, this.handleStoreModified, this);
  }

  handleStoreModified() {
    this.checkAuth();
  }

  checkAuth() {
    const pilot = dataService.getStoreContent('pilot');
    if (pilot && !pilot.error) {
      if (!this.state.authChecked || !this.state.isLoggedIn) {
        this.setState({ authChecked: true, isLoggedIn: true });
      }
      return;
    }

    const loadingError = dataService.getLoadingError();
    if ((pilot && pilot.error) || loadingError) {
      if (!this.state.authChecked || this.state.isLoggedIn) {
        this.setState({ authChecked: true, isLoggedIn: false });
      }
      return;
    }

    if (!dataService.isRequestPending) {
      dataService.requestServerData();
    }
  }

  render() {
    if (!this.state.authChecked) {
      return <SectionLoader/>;
    }

    if (this.state.isLoggedIn) {
      const ownFlights = dataService.store && dataService.store.flights;
      const flightId = this.props.match.params.id;
      if (ownFlights && ownFlights[flightId]) {
        return <FlightView {...this.props}/>;
      }
      return (
        <PublicFlightPage
          {...this.props}
          isNavigationEnabled={this.state.isLoggedIn}
        />
      );
    }

    return <PublicFlightPage {...this.props} isNavigationEnabled={false}/>;
  }
}


FlightRoute.propTypes = {
  match: shape({
    params: shape({
      id: string.isRequired
    }).isRequired
  }).isRequired
};
