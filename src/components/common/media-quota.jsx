import React from 'react';
import { object } from 'prop-types';
import { formatByteSize } from '../../utils/media';

require('./media-quota.less');


export default class MediaQuota extends React.Component {
  render() {
    const { quota } = this.props;
    if (!quota) {
      return null;
    }
    const used = Number(quota.usedBytes) || 0;
    const total = Number(quota.quotaBytes) || 0;
    const percent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
    const remaining = Number(quota.remainingBytes) || 0;

    return (
      <div className='media-quota' data-testid='media-quota'>
        <div className='media-quota-bar'>
          <div
            className={`media-quota-bar-fill${percent >= 90 ? ' x-high' : ''}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className='media-quota-text'>
          {formatByteSize(used)} used of {formatByteSize(total)} · {formatByteSize(remaining)} left
        </span>
      </div>
    );
  }
}


MediaQuota.propTypes = {
  quota: object
};
