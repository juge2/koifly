import React from 'react';
import { bool, func, number, string } from 'prop-types';
import MediaUploadArea from './media-upload-area';
import mediaService from '../../services/media-service';
import { formatByteSize } from '../../utils/media';

require('./media-uploader.less');


const MAX_AUTO_RETRIES = 2;
const RETRY_DELAY_MS = 1000;
const DONE_REMOVE_DELAY_MS = 2500;


export default class MediaUploader extends React.Component {
  constructor() {
    super();
    this.state = { queue: [] };
    this.items = [];
    this.activeId = null;
    this.nextId = 1;
    this.mounted = false;
    this.hasQueuedItems = false;
    this.retryTimers = {};
    this.removeTimers = {};

    this.handleFiles = this.handleFiles.bind(this);
    this.handleRetry = this.handleRetry.bind(this);
    this.handleRemove = this.handleRemove.bind(this);
  }

  componentDidMount() {
    this.mounted = true;
  }

  componentWillUnmount() {
    this.mounted = false;
    Object.keys(this.retryTimers).forEach(key => clearTimeout(this.retryTimers[key]));
    Object.keys(this.removeTimers).forEach(key => clearTimeout(this.removeTimers[key]));
    this.retryTimers = {};
    this.removeTimers = {};
  }

  handleFiles(files) {
    const flightId = this.props.flightId;
    const items = files.map(file => ({
      id: `media-upload-${this.nextId++}`,
      flightId,
      file,
      name: file.name || 'File',
      size: file.size || 0,
      status: 'queued',
      progress: 0,
      attempts: 0,
      error: null
    }));
    this.setItems(this.items.concat(items));
    this.processNext();
  }

  handleRetry(id) {
    const item = this.items.find(entry => entry.id === id);
    if (!item || item.status === 'uploading') {
      return;
    }
    this.updateItem(id, { status: 'queued', attempts: 0, progress: 0, error: null });
    this.processNext();
  }

  handleRemove(id) {
    const item = this.items.find(entry => entry.id === id);
    if (!item || item.status === 'uploading') {
      return;
    }
    this.setItems(this.items.filter(entry => entry.id !== id));
  }

  setItems(items) {
    this.items = items;
    if (this.mounted) {
      this.setState({ queue: items.slice() });
    }
    const hasQueuedItems = items.length > 0;
    if (hasQueuedItems !== this.hasQueuedItems) {
      this.hasQueuedItems = hasQueuedItems;
      if (this.props.onQueueChange) {
        this.props.onQueueChange(hasQueuedItems);
      }
    }
  }

  updateItem(id, changes) {
    this.setItems(this.items.map(item => (
      item.id === id ? Object.assign({}, item, changes) : item
    )));
  }

  processNext() {
    if (this.activeId || !this.mounted) {
      return;
    }
    const next = this.items.find(item => item.status === 'queued');
    if (!next) {
      return;
    }
    if (!next.flightId) {
      this.updateItem(next.id, {
        status: 'error',
        error: 'Flight is not saved yet.'
      });
      this.processNext();
      return;
    }

    this.activeId = next.id;
    this.updateItem(next.id, { status: 'uploading', progress: 0, error: null });
    const startedItem = Object.assign({}, next, { status: 'uploading' });

    mediaService
      .uploadFile(next.flightId, startedItem.file, {
        onProgress: progress => {
          if (this.mounted && this.activeId === next.id) {
            this.updateItem(next.id, { progress: progress.percent });
          }
        }
      })
      .then(response => {
        if (!response || response.error) {
          throw response && response.error ? response.error : new Error('Upload failed.');
        }
        this.updateItem(next.id, { status: 'done', progress: 100, error: null });
        if (this.props.onUploaded) {
          this.props.onUploaded(response.media, response.quota, next.flightId);
        }
        this.removeTimers[next.id] = setTimeout(() => {
          if (!this.mounted) {
            return;
          }
          this.setItems(this.items.filter(item => item.id !== next.id));
        }, DONE_REMOVE_DELAY_MS);
      })
      .catch(error => {
        const retryable = Boolean(error && error.retryable);
        const attempts = startedItem.attempts + (retryable ? 1 : 0);
        const message = error && error.message ? error.message : 'Upload failed.';
        if (retryable && attempts <= MAX_AUTO_RETRIES) {
          this.updateItem(next.id, { status: 'retrying', attempts, error: message });
          this.retryTimers[next.id] = setTimeout(() => {
            delete this.retryTimers[next.id];
            if (!this.mounted) {
              return;
            }
            this.updateItem(next.id, { status: 'queued', progress: 0 });
            this.processNext();
          }, RETRY_DELAY_MS * attempts);
          return;
        }
        this.updateItem(next.id, {
          status: 'error',
          attempts,
          error: message
        });
      })
      .then(() => {
        if (this.activeId === next.id) {
          this.activeId = null;
        }
        this.processNext();
      });
  }

  renderQueue() {
    if (!this.state.queue.length) {
      return null;
    }

    return (
      <div className='media-upload-queue' aria-live='polite'>
        {this.state.queue.map(item => {
          let statusText = '';
          if (item.status === 'uploading') {
            statusText = `Uploading… ${item.progress || 0}%`;
          } else if (item.status === 'queued') {
            statusText = 'Queued';
          } else if (item.status === 'retrying') {
            statusText = `Connection issue, retrying (${item.attempts}/${MAX_AUTO_RETRIES})…`;
          } else if (item.status === 'done') {
            statusText = 'Uploaded';
          } else if (item.status === 'error') {
            statusText = item.error || 'Upload failed.';
          }

          return (
            <div className={`media-upload-item x-${item.status}`} key={item.id}>
              <div className='media-upload-item-info'>
                <span className='media-upload-item-name'>{item.name}</span>
                <span className='media-upload-item-size'>{formatByteSize(item.size)}</span>
              </div>
              <div className='media-upload-item-progress'>
                <div
                  className='media-upload-item-progress-bar'
                  style={{ width: `${item.status === 'done' ? 100 : (item.progress || 0)}%` }}
                />
              </div>
              <div className='media-upload-item-footer'>
                <span className='media-upload-item-status'>{statusText}</span>
                {item.status === 'error' && (
                  <button
                    type='button'
                    className='media-upload-item-action'
                    onClick={() => this.handleRetry(item.id)}
                  >
                    Retry
                  </button>
                )}
                {item.status !== 'uploading' && item.status !== 'retrying' && (
                  <button
                    type='button'
                    className='media-upload-item-action'
                    onClick={() => this.handleRemove(item.id)}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  render() {
    const { isCompact, isDisabled, label } = this.props;
    return (
      <div className='media-uploader'>
        <MediaUploadArea
          isCompact={isCompact}
          isDisabled={isDisabled}
          label={label}
          onFiles={this.handleFiles}
        />
        {this.renderQueue()}
      </div>
    );
  }
}


MediaUploader.defaultProps = {
  flightId: null,
  isCompact: false,
  isDisabled: false,
  label: 'Upload media',
  onQueueChange: null,
  onUploaded: null
};

MediaUploader.propTypes = {
  flightId: number,
  isCompact: bool,
  isDisabled: bool,
  label: string,
  onQueueChange: func,
  onUploaded: func
};
