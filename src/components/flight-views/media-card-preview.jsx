import React from 'react';
import { object } from 'prop-types';
import { isDirectMediaUrl } from '../../utils/media';

require('./flight-media.less');


function getUrlHost(url) {
  try {
    return new URL(url).hostname;
  } catch (error) {
    return 'external link';
  }
}


export default class MediaCardPreview extends React.Component {
  constructor() {
    super();
    this.state = { failed: false };
  }

  render() {
    const { media } = this.props;
    if (this.state.failed) {
      return (
        <span className='flight-media-card-fallback'>
          <span className='flight-media-card-fallback-icon' aria-hidden='true'>↗</span>
          <span>{getUrlHost(media.externalUrl)}</span>
        </span>
      );
    }

    const isUpload = media.source === 'upload';
    if (media.type === 'photo' && (isUpload || isDirectMediaUrl(media.externalUrl, 'photo'))) {
      return (
        <img
          className='flight-media-card-image'
          src={media.url}
          alt=''
          loading='lazy'
          referrerPolicy='no-referrer'
          onError={() => this.setState({ failed: true })}
        />
      );
    }

    if (media.type === 'video' && (isUpload || isDirectMediaUrl(media.externalUrl, 'video'))) {
      return (
        <React.Fragment>
          <video
            className='flight-media-card-video'
            src={media.url}
            preload='metadata'
            muted={true}
            playsInline={true}
            onError={() => this.setState({ failed: true })}
          />
          <span className='flight-media-card-play' aria-hidden='true'>▶</span>
        </React.Fragment>
      );
    }

    if (media.source === 'external') {
      return (
        <span className='flight-media-card-fallback'>
          <span className='flight-media-card-fallback-icon' aria-hidden='true'>↗</span>
          <span>{getUrlHost(media.externalUrl)}</span>
        </span>
      );
    }

    return (
      <span className='flight-media-card-fallback'>
        <span className='flight-media-card-fallback-icon' aria-hidden='true'>▤</span>
        <span>{media.fileName || 'File'}</span>
      </span>
    );
  }
}


MediaCardPreview.propTypes = {
  media: object.isRequired
};


