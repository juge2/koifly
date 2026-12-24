import React from 'react';
import { arrayOf, bool, func, number, object, string } from 'prop-types';
import CollapsibleSection from '../common/section/collapsible-section';
import FlightMediaModal from './flight-media-modal';
import MediaCardPreview from './media-card-preview';
import MediaQuota from '../common/media-quota';
import MediaUploader from './media-uploader';
import mediaService from '../../services/media-service';
import {
  formatByteSize,
  formatMediaDate,
  getMediaDownloadName,
  getMediaDownloadUrl
} from '../../utils/media';
import { getNotesForMedia } from '../../utils/flight-notes';

require('./flight-media.less');


export default class FlightMediaSection extends React.Component {
  constructor() {
    super();
    this.state = {
      modal: null,
      deletingId: null,
      deleteError: null,
      hasUploadActivity: false
    };
    this.handleUploaded = this.handleUploaded.bind(this);
    this.handleUploadActivity = this.handleUploadActivity.bind(this);
    this.handleOpenExternalModal = this.handleOpenExternalModal.bind(this);
    this.handleOpenEditModal = this.handleOpenEditModal.bind(this);
    this.handleCloseModal = this.handleCloseModal.bind(this);
    this.handleSaveModal = this.handleSaveModal.bind(this);
    this.handleDelete = this.handleDelete.bind(this);
  }

  handleUploaded(media, quota, uploadFlightId) {
    if (uploadFlightId !== undefined && uploadFlightId !== null &&
      String(uploadFlightId) !== String(this.props.flightId)
    ) {
      return;
    }
    if (this.props.onMediaAdded) {
      this.props.onMediaAdded(media, quota, uploadFlightId);
    }
  }

  handleUploadActivity(hasUploadActivity) {
    if (hasUploadActivity !== this.state.hasUploadActivity) {
      this.setState({ hasUploadActivity });
    }
  }

  handleOpenExternalModal() {
    this.setState({ modal: { mode: 'external', media: null } });
  }

  handleOpenEditModal(media) {
    this.setState({ modal: { mode: 'edit', media } });
  }

  handleCloseModal() {
    this.setState({ modal: null });
  }

  handleSaveModal(data) {
    const modal = this.state.modal;
    if (!modal) {
      return Promise.resolve();
    }
    if (modal.mode === 'external') {
      const flightId = this.props.flightId;
      return mediaService
        .addExternalMedia(flightId, data)
        .then(response => {
          if (String(this.props.flightId) === String(flightId) && this.props.onMediaAdded) {
            this.props.onMediaAdded(response.media, response.quota, flightId);
          }
          return response;
        });
    }

    return mediaService
      .updateMedia(modal.media.id, data)
      .then(response => {
        if (this.props.onMediaUpdated) {
          this.props.onMediaUpdated(response.media, response.quota);
        }
        return response;
      });
  }

  handleDelete(media) {
    if (this.state.deletingId) {
      return;
    }
    if (!window.confirm(`Delete "${media.title || 'this media'}"?`)) {
      return;
    }
    this.setState({ deletingId: media.id, deleteError: null });
    mediaService
      .deleteMedia(media.id)
      .then(response => {
        this.setState({ deletingId: null });
        if (this.props.onMediaDeleted) {
          this.props.onMediaDeleted(response);
        }
      })
      .catch(error => {
        this.setState({
          deletingId: null,
          deleteError: error && error.message ? error.message : 'Couldn\'t delete media.'
        });
      });
  }

  renderDownloadLink(media) {
    const downloadUrl = getMediaDownloadUrl(media);
    if (!downloadUrl) {
      return null;
    }
    const isExternal = media.source === 'external';
    return (
      <a
        className='flight-media-card-download'
        href={downloadUrl}
        download={isExternal ? getMediaDownloadName(media) : (media.fileName || undefined)}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
      >
        Download
      </a>
    );
  }

  renderCard(media) {
    const { canEdit, notes, onOpenMedia, onOpenNote } = this.props;
    const linkedNotes = notes ? getNotesForMedia(notes, media.id) : [];
    const isDeleting = this.state.deletingId === media.id;

    return (
      <div className='flight-media-card' key={media.id} data-media-id={media.id}>
        <button
          type='button'
          className='flight-media-card-preview'
          title='Open media'
          aria-label={`Open media ${media.title || ''}`}
          onClick={() => onOpenMedia && onOpenMedia(media.id)}
        >
          <MediaCardPreview media={media}/>
          {media.source === 'external' && (
            <span className='flight-media-badge x-source'>External</span>
          )}
          {media.gpsLat !== null && media.gpsLat !== undefined &&
            media.gpsLng !== null && media.gpsLng !== undefined && (
              <span className='flight-media-badge x-gps'>GPS</span>
            )}
        </button>

        <div className='flight-media-card-info'>
          <div className='flight-media-card-title'>{media.title || media.fileName || 'Media'}</div>
          {media.caption && (
            <div className='flight-media-card-caption'>{media.caption}</div>
          )}
          <div className='flight-media-card-meta'>
            {media.takenAt && <span>{formatMediaDate(media.takenAt)}</span>}
            {media.source === 'upload' && media.sizeBytes ? (
              <span>{formatByteSize(media.sizeBytes)}</span>
            ) : null}
            {(media.gpsLat !== null && media.gpsLat !== undefined &&
              media.gpsLng !== null && media.gpsLng !== undefined) && (
                <span>
                  {Number(media.gpsLat).toFixed(4)}, {Number(media.gpsLng).toFixed(4)}
                </span>
            )}
          </div>
          {linkedNotes.length > 0 && (
            <div className='flight-media-card-notes'>
              {linkedNotes.map(note => (
                <button
                  type='button'
                  className='flight-media-linked-note'
                  key={note.id}
                  onClick={() => onOpenNote && onOpenNote(note.id)}
                >
                  Note {note.number}{note.title ? `: ${note.title}` : ''}
                </button>
              ))}
            </div>
          )}
          {(canEdit || Boolean(getMediaDownloadUrl(media))) && (
            <div className='flight-media-card-actions'>
              {this.renderDownloadLink(media)}
              {canEdit && (
                <button
                  type='button'
                  className='flight-media-card-action'
                  onClick={() => this.handleOpenEditModal(media)}
                >
                  Edit
                </button>
              )}
              {canEdit && (
                <button
                  type='button'
                  className='flight-media-card-action x-danger'
                  disabled={isDeleting}
                  onClick={() => this.handleDelete(media)}
                >
                  {isDeleting ? 'Deleting...' : 'Delete'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  render() {
    const {
      canEdit,
      error,
      flightId,
      isLoading,
      media,
      onRetryLoad,
      quota,
      sectionProps
    } = this.props;
    const mediaList = Array.isArray(media) ? media : null;
    const { modal, deleteError, hasUploadActivity } = this.state;

    return (
      <CollapsibleSection
        {...sectionProps}
        title='Media'
        sectionKey='media'
      >
        <div className='flight-media'>
          {error && (
            <div className='flight-media-error' role='alert'>
              <span>{error.message || 'Couldn\'t load media.'}</span>
              {onRetryLoad && (
                <button
                  type='button'
                  className='flight-media-card-action'
                  onClick={onRetryLoad}
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {deleteError && (
            <div className='flight-media-error' role='alert'>{deleteError}</div>
          )}

          {canEdit && (
            <div className='flight-media-toolbar'>
              <MediaUploader
                flightId={flightId}
                onQueueChange={this.handleUploadActivity}
                onUploaded={this.handleUploaded}
              />
              <button
                type='button'
                className='flight-media-add-link'
                onClick={this.handleOpenExternalModal}
              >
                Add external link
              </button>
            </div>
          )}

          {quota && hasUploadActivity && <MediaQuota quota={quota}/>}

          {isLoading && !mediaList && (
            <div className='flight-media-empty'>Loading media...</div>
          )}

          {mediaList && mediaList.length === 0 && (
            <div className='flight-media-empty'>
              {canEdit
                ? 'No media yet. Upload photos/videos or add an external link.'
                : 'No media for this flight.'}
            </div>
          )}

          {mediaList && mediaList.length > 0 && (
            <div className='flight-media-grid'>
              {mediaList.map(item => this.renderCard(item))}
            </div>
          )}
        </div>

        {modal && (
          <FlightMediaModal
            mode={modal.mode}
            media={modal.media}
            flightDate={this.props.flightDate}
            flightTime={this.props.flightTime}
            startCoords={this.props.startCoords}
            onClose={this.handleCloseModal}
            onSave={this.handleSaveModal}
          />
        )}
      </CollapsibleSection>
    );
  }
}


FlightMediaSection.defaultProps = {
  canEdit: false,
  error: null,
  flightDate: null,
  flightTime: null,
  isLoading: false,
  media: null,
  notes: null,
  onMediaAdded: null,
  onMediaDeleted: null,
  onMediaUpdated: null,
  onOpenMedia: null,
  onOpenNote: null,
  onRetryLoad: null,
  quota: null,
  sectionProps: null,
  startCoords: null
};

FlightMediaSection.propTypes = {
  canEdit: bool,
  error: object,
  flightDate: string,
  flightId: number.isRequired,
  flightTime: string,
  isLoading: bool,
  media: arrayOf(object),
  notes: object,
  onMediaAdded: func,
  onMediaDeleted: func,
  onMediaUpdated: func,
  onOpenMedia: func,
  onOpenNote: func,
  onRetryLoad: func,
  quota: object,
  sectionProps: object,
  startCoords: object
};
