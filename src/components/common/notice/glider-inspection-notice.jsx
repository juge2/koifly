import React from 'react';
import { func } from 'prop-types';
import browserHistory from '../../../services/browser-history';
import dataServiceConstants from '../../../constants/data-service-constants';
import GliderModel from '../../../models/glider';
import navigationService from '../../../services/navigation-service';
import Notice from './notice';
import PubSub from '../../../utils/pubsub';

require('./glider-inspection-notice.less');

const STORAGE_KEY_PREFIX = 'koifly-glider-inspection-dismissed-';


class GliderInspectionNotice extends React.Component {
  constructor() {
    super();
    this.wrapperRef = React.createRef();
    this.lastReportedHeight = null;

    this.handleStoreModified = this.handleStoreModified.bind(this);
  }

  componentDidMount() {
    PubSub.on(dataServiceConstants.STORE_MODIFIED_EVENT, this.handleStoreModified, this);
    this.unlistenHistory = browserHistory.listen(() => this.forceUpdate());
    this.reportHeight();
  }

  componentDidUpdate() {
    this.reportHeight();
  }

  componentWillUnmount() {
    PubSub.removeListener(dataServiceConstants.STORE_MODIFIED_EVENT, this.handleStoreModified, this);
    if (this.unlistenHistory) {
      this.unlistenHistory();
    }
    if (this.lastReportedHeight) {
      this.props.onHeightChange(0);
    }
  }

  handleStoreModified() {
    this.forceUpdate();
  }

  handleClose(glider) {
    try {
      localStorage.setItem(STORAGE_KEY_PREFIX + glider.id, glider.inspectionSignature);
    } catch (error) { /* localStorage may be unavailable */ }
    this.forceUpdate();
  }

  isDismissed(glider) {
    try {
      return localStorage.getItem(STORAGE_KEY_PREFIX + glider.id) === glider.inspectionSignature;
    } catch (error) {
      return false;
    }
  }

  getCurrentGliderId() {
    const match = window.location.pathname.match(/^\/glider\/(\d+)/);
    return match ? Number(match[1]) : null;
  }

  getInspectionAlerts() {
    return GliderModel.getInspectionAlerts();
  }

  reportHeight() {
    const height = this.wrapperRef.current ? this.wrapperRef.current.offsetHeight : 0;

    if (height !== this.lastReportedHeight) {
      this.lastReportedHeight = height;
      this.props.onHeightChange(height);
    }
  }

  renderBanner(glider, isCurrentGlider) {
    const isDue = glider.inspectionStatus === 'due';
    const reason = isDue ? glider.inspectionDueReason : glider.inspectionWarningReason;

    return (
      <div
        key={glider.id}
        className={'glider-inspection-banner-item ' + (isDue ? 'x-due' : 'x-warning')}
      >
        <Notice
          isScrollToTopEnabled={false}
          text={(
            <span>
              {isDue ? 'Inspection due:' : 'Inspection due soon:'}{' '}
              <a
                href={`/glider/${glider.id}`}
                onClick={event => {
                  if (event.ctrlKey || event.metaKey) {
                    return;
                  }
                  event.preventDefault();
                  navigationService.goToItemView('glider', glider.id);
                }}
              >
                {glider.name}
              </a>
              {reason ? ` — ${reason}` : ''}
            </span>
          )}
          onClose={isCurrentGlider ? undefined : () => this.handleClose(glider)}
        />
      </div>
    );
  }

  render() {
    const currentGliderId = this.getCurrentGliderId();
    const alerts = this.getInspectionAlerts().filter(glider => {
      return glider.id === currentGliderId || !this.isDismissed(glider);
    });

    if (!alerts.length) {
      return null;
    }

    return (
      <div className='glider-inspection-banner' ref={this.wrapperRef}>
        <div className='glider-inspection-banner-inner'>
          {alerts.map(glider => this.renderBanner(glider, glider.id === currentGliderId))}
        </div>
      </div>
    );
  }
}


GliderInspectionNotice.propTypes = {
  onHeightChange: func.isRequired
};


export default GliderInspectionNotice;
