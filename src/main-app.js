import { hot } from 'react-hot-loader/root';
import React, { Suspense } from 'react';
import ReactDOM from 'react-dom';
import { Router, Route, Switch } from 'react-router-dom';
import browserHistory from './services/browser-history';
import ScrollToTop from './components/common/scroll-to-top';
import ErrorBoundary from './components/common/error-boundary';
import SectionLoader from './components/common/section/section-loader';

import Koifly from './components/koifly';

const FlightEditView = React.lazy(() => import('./components/flight-views/flight-edit-view'));
const FlightIgcEditView = React.lazy(() => import('./components/flight-views/flight-igc-edit-view'));
const FlightListView = React.lazy(() => import('./components/flight-views/flight-list-view'));
const FlightRoute = React.lazy(() => import('./components/flight-views/flight-route'));
const FlightView = React.lazy(() => import('./components/flight-views/flight-view'));
const XcRulesView = React.lazy(() => import('./components/flight-views/xc-rules-view'));
const SiteEditView = React.lazy(() => import('./components/site-views/site-edit-view'));
const SiteListMapView = React.lazy(() => import('./components/site-views/site-list-map-view'));
const SiteListView = React.lazy(() => import('./components/site-views/site-list-view'));
const SiteView = React.lazy(() => import('./components/site-views/site-view'));
const GliderEditView = React.lazy(() => import('./components/glider-views/glider-edit-view'));
const GliderListView = React.lazy(() => import('./components/glider-views/glider-list-view'));
const GliderView = React.lazy(() => import('./components/glider-views/glider-view'));
const StatsView = React.lazy(() => import('./components/stats-views/stats-view'));
const GroupView = React.lazy(() => import('./components/group-views/group-view'));
const GroupInviteView = React.lazy(() => import('./components/group-views/group-invite-view'));
const PilotFlightsUpload = React.lazy(() => import('./components/pilot-views/pilot-flights-upload'));
const PilotChangePassword = React.lazy(() => import('./components/pilot-views/pilot-change-password'));
const PilotEditView = React.lazy(() => import('./components/pilot-views/pilot-edit-view'));
const PilotView = React.lazy(() => import('./components/pilot-views/pilot-view'));
const Signup = React.lazy(() => import('./components/public-views/signup'));
const Login = React.lazy(() => import('./components/public-views/login'));
const OneTimeLogin = React.lazy(() => import('./components/public-views/one-time-login'));
const InitiateResetPassword = React.lazy(() => import('./components/public-views/initiate-reset-password'));
const ResetPassword = React.lazy(() => import('./components/public-views/reset-password'));
const EmailVerified = React.lazy(() => import('./components/public-views/email-verified'));
const InvalidVerificationLink = React.lazy(() => import('./components/public-views/invalid-verification-link'));
const PageNotFound = React.lazy(() => import('./components/public-views/page-not-found'));


const HotRouter = hot(Router);

function mainApp() {
  ReactDOM.render(
    (
      <HotRouter history={browserHistory}>
        <ScrollToTop>
          <ErrorBoundary
            title='Something went wrong'
            message='The page could not be displayed. Please reload and try again.'
          >
            <Koifly>
              <Suspense fallback={<SectionLoader/>}>
                <Switch>
                  <Route path='/flights' component={FlightListView}/>
                  <Route path='/flight/0/edit' component={FlightEditView}/>
                  <Route path='/flight/:id/igc/edit' component={FlightIgcEditView}/>
                  <Route path='/flight/:id/edit' component={FlightEditView}/>
                  <Route
                    path='/flight/:id/replay'
                    render={props => <FlightView {...props} isReplayOnly={true}/>}
                  />
                  <Route path='/flight/:id' component={FlightRoute}/>
                  <Route path='/xc-rules' component={XcRulesView}/>
                  <Route path='/sites/map' component={SiteListMapView}/>
                  <Route path='/sites' component={SiteListView}/>
                  <Route path='/site/0/edit' component={SiteEditView}/>
                  <Route path='/site/:id/edit' component={SiteEditView}/>
                  <Route path='/site/:id' component={SiteView}/>
                  <Route path='/gliders' component={GliderListView}/>
                  <Route path='/glider/0/edit' component={GliderEditView}/>
                  <Route path='/glider/:id/edit' component={GliderEditView}/>
                  <Route path='/glider/:id' component={GliderView}/>
                  <Route path='/stats' component={StatsView}/>
                  <Route path='/groups/invite/:selector/:verifier' component={GroupInviteView}/>
                  <Route path='/group/:id' component={GroupView}/>
                  <Route path='/pilot/edit/change-password' component={PilotChangePassword}/>
                  <Route path='/pilot/edit/flights-upload' component={PilotFlightsUpload}/>
                  <Route path='/pilot/edit' component={PilotEditView}/>
                  <Route path='/pilot' component={PilotView}/>
                  <Route path='/signup' component={Signup}/>
                  <Route path='/login' component={Login}/>
                  <Route path='/one-time-login' component={OneTimeLogin}/>
                  <Route path='/reset-password/:pilotId/:authToken' component={ResetPassword}/>
                  <Route path='/reset-password' component={InitiateResetPassword}/>
                  <Route path='/email-verification/:pilotId/:authToken' component={EmailVerified}/>
                  <Route path='/invalid-verification-link' component={InvalidVerificationLink}/>
                  <Route component={PageNotFound}/>
                </Switch>
              </Suspense>
            </Koifly>
          </ErrorBoundary>
        </ScrollToTop>
      </HotRouter>
    ),
    document.getElementById('koifly')
  );
}


document.addEventListener('DOMContentLoaded', mainApp);
