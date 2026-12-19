import React from 'react';
import { arrayOf, func, object } from 'prop-types';
import FlightMediaModal from './flight-media-modal';
import MediaUploadArea from './media-upload-area';
import { MEDIA_TYPES, formatByteSize } from '../../utils/media';

require('./flight-media.less');


function getStagedLabel(item) {
  if (item.kind === 'external') {
    return item.data.title || item.data.externalUrl || 'External link';
  }
  return item.file && item.file.name ? item.file.name : 'File';
}


function getTypeLabel(type) {
  if (type === 'photo') {
    return 'Photo';
  }
  if (type === 'video') {
    return 'Video';
  }
  return 'File';
}


function getStagedMeta(item) {
  if (item.kind === 'external') {
    const type = MEDIA_TYPES.indexOf(item.data.type) !== -1 ? item.data.type : 'file';
    return `${getTypeLabel(type)} link · ${item.data.externalUrl}`;
  }
  return `${formatByteSize(item.file.size || 0)} · ${item.file.type || 'file'}`;
}


export default class FlightStagedMediaEditor extends React.Component {
  constructor() {
    super();
    this.state = { showExternalModal: false };
    this.nextKey = 1;

    this.handleFiles = this.handleFiles.bind(this);
    this.handleOpenExternal = this.handleOpenExternal.bind(this);
    this.handleCloseExternal = this.handleCloseExternal.bind(this);
    this.handleAddExternal = this.handleAddExternal.bind(this);
    this.handleRemove = this.handleRemove.bind(this);
  }

  handleFiles(files) {
    const items = files.map(file => ({
      key: `staged-file-${this.nextKey++}`,
      kind: 'file',
      file
    }));
    this.props.onChange(this.props.stagedMedia.concat(items));
  }

  handleOpenExternal() {
    this.setState({ showExternalModal: true });
  }

  handleCloseExternal() {
    this.setState({ showExternalModal: false });
  }

  handleAddExternal(data) {
    const item = {
      key: `staged-external-${this.nextKey++}`,
      kind: 'external',
      data
    };
    this.props.onChange(this.props.stagedMedia.concat(item));
    return Promise.resolve(item);
  }

  handleRemove(key) {
    this.props.onChange(this.props.stagedMedia.filter(item => item.key !== key));
  }

  render() {
    const { stagedMedia } = this.props;
    return (
      <div className='flight-staged-media'>
        <div className='flight-staged-media-label'>Media:</div>
        <div className='flight-staged-media-hint'>
          Add photos, videos, or external links now. Files upload after the flight is saved.
        </div>

        <div className='flight-staged-media-controls'>
          <MediaUploadArea
            label='Add media files'
            hint='or drop photos/videos here'
            onFiles={this.handleFiles}
          />
          <button
            type='button'
            className='flight-media-add-link'
            onClick={this.handleOpenExternal}
          >
            Add external link
          </button>
        </div>

        {stagedMedia.length > 0 && (
          <div className='flight-staged-media-list'>
            {stagedMedia.map(item => (
              <div className='flight-staged-media-item' key={item.key} data-staged-kind={item.kind}>
                <div className='flight-staged-media-item-info'>
                  <div className='flight-staged-media-item-title'>{getStagedLabel(item)}</div>
                  <div className='flight-staged-media-item-meta'>{getStagedMeta(item)}</div>
                </div>
                <button
                  type='button'
                  className='flight-media-card-action x-danger'
                  onClick={() => this.handleRemove(item.key)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        {this.state.showExternalModal && (
          <FlightMediaModal
            mode='external'
            onClose={this.handleCloseExternal}
            onSave={this.handleAddExternal}
          />
        )}
      </div>
    );
  }
}


FlightStagedMediaEditor.defaultProps = {
  stagedMedia: []
};

FlightStagedMediaEditor.propTypes = {
  onChange: func.isRequired,
  stagedMedia: arrayOf(object)
};
