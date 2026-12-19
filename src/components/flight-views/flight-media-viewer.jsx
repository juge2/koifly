import React from 'react';
import { arrayOf, func, object } from 'prop-types';
import Modal from '../common/modal';
import {
  formatByteSize,
  formatMediaDate,
  getMediaDownloadName,
  getMediaDownloadUrl,
  isDirectMediaUrl
} from '../../utils/media';

require('./flight-media.less');


function getTypeLabel(type) {
  if (type === 'photo') {
    return 'Photo';
  }
  if (type === 'video') {
    return 'Video';
  }
  return 'File';
}


const MIN_WINDOW_WIDTH = 360;
const MIN_WINDOW_HEIGHT = 300;
const WINDOW_MARGIN = 24;


export default class FlightMediaViewer extends React.Component {
  constructor() {
    super();
    this.state = {
      previewError: false,
      isFullscreen: false,
      isFallbackFullscreen: false,
      isInfoPinned: false,
      isResizing: false,
      windowSize: null
    };
    this.viewerRef = null;
    this.resizeData = null;

    this.setViewerRef = this.setViewerRef.bind(this);
    this.handleFullscreenToggle = this.handleFullscreenToggle.bind(this);
    this.handleFullscreenChange = this.handleFullscreenChange.bind(this);
    this.handleEscape = this.handleEscape.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleWindowResize = this.handleWindowResize.bind(this);
    this.handleResizeStart = this.handleResizeStart.bind(this);
    this.handleResizeMove = this.handleResizeMove.bind(this);
    this.handleResizeEnd = this.handleResizeEnd.bind(this);
    this.handlePrevious = this.handlePrevious.bind(this);
    this.handleNext = this.handleNext.bind(this);
    this.handleInfoToggle = this.handleInfoToggle.bind(this);
  }

  componentDidMount() {
    document.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', this.handleFullscreenChange);
    window.addEventListener('resize', this.handleWindowResize);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.media && this.props.media &&
      prevProps.media.id !== this.props.media.id
    ) {
      this.setState({ previewError: false });
    }
  }

  componentWillUnmount() {
    document.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('mozfullscreenchange', this.handleFullscreenChange);
    window.removeEventListener('resize', this.handleWindowResize);
    this.handleResizeEnd();

    const modal = this.getModalElement();
    const fullscreenElement = this.getFullscreenElement();
    if (modal && fullscreenElement === modal) {
      const exit = document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.mozCancelFullScreen;
      if (exit) {
        try {
          const promise = exit.call(document);
          if (promise && promise.catch) {
            promise.catch(() => {});
          }
        } catch (error) {
          // ignore
        }
      }
    }
  }

  handlePrevious(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const previous = this.getAdjacentMedia(-1);
    if (previous && this.props.onSelectMedia) {
      this.props.onSelectMedia(previous.id);
    }
  }

  handleNext(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const next = this.getAdjacentMedia(1);
    if (next && this.props.onSelectMedia) {
      this.props.onSelectMedia(next.id);
    }
  }

  handleInfoToggle() {
    this.setState(state => ({ isInfoPinned: !state.isInfoPinned }));
  }

  handleKeyDown(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    const target = event.target;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || '')) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      this.handlePrevious(event);
    } else {
      this.handleNext(event);
    }
  }

  handleFullscreenToggle() {
    if (this.state.isFullscreen || this.isNativeFullscreen()) {
      this.exitFullscreen();
      return;
    }

    const modal = this.getModalElement();
    const request = modal && (
      modal.requestFullscreen ||
      modal.webkitRequestFullscreen ||
      modal.mozRequestFullScreen
    );
    if (!request) {
      this.enterFallbackFullscreen();
      return;
    }

    let result;
    try {
      result = request.call(modal);
    } catch (error) {
      this.enterFallbackFullscreen();
      return;
    }
    if (result && typeof result.then === 'function') {
      result
        .then(() => {
          this.setState({ isFullscreen: true, isFallbackFullscreen: false });
        })
        .catch(() => {
          this.enterFallbackFullscreen();
        });
    }
  }

  handleFullscreenChange() {
    const isNative = this.isNativeFullscreen();
    if (isNative) {
      this.setState({ isFullscreen: true, isFallbackFullscreen: false });
    } else if (!this.state.isFallbackFullscreen) {
      this.setState({ isFullscreen: false });
    }
  }

  handleEscape() {
    if (this.isNativeFullscreen() || this.state.isFullscreen) {
      this.exitFullscreen();
      return;
    }
    this.props.onClose();
  }

  handleWindowResize() {
    if (this.state.isFullscreen || this.isNativeFullscreen()) {
      return;
    }
    const size = this.state.windowSize;
    if (!size) {
      return;
    }
    const maxWidth = Math.max(280, window.innerWidth - WINDOW_MARGIN);
    const maxHeight = Math.max(240, window.innerHeight - WINDOW_MARGIN);
    const width = Math.min(size.width, maxWidth);
    const height = Math.min(size.height, maxHeight);
    if (width !== size.width || height !== size.height) {
      this.setState({ windowSize: { width, height } });
    }
  }

  handleResizeStart(event) {
    if (this.state.isFullscreen || this.isNativeFullscreen()) {
      return;
    }
    const modal = this.getModalElement();
    if (!modal) {
      return;
    }
    event.preventDefault();
    const rect = modal.getBoundingClientRect();
    this.resizeData = {
      startX: event.clientX,
      startY: event.clientY,
      startWidth: rect.width,
      startHeight: rect.height
    };
    this.setState({ isResizing: true });
    window.addEventListener('pointermove', this.handleResizeMove);
    window.addEventListener('pointerup', this.handleResizeEnd);
    window.addEventListener('pointercancel', this.handleResizeEnd);
  }

  handleResizeMove(event) {
    if (!this.resizeData) {
      return;
    }
    const maxWidth = Math.max(280, window.innerWidth - WINDOW_MARGIN);
    const maxHeight = Math.max(240, window.innerHeight - WINDOW_MARGIN);
    const minWidth = Math.min(MIN_WINDOW_WIDTH, maxWidth);
    const minHeight = Math.min(MIN_WINDOW_HEIGHT, maxHeight);
    const width = Math.min(maxWidth, Math.max(
      minWidth,
      this.resizeData.startWidth + (event.clientX - this.resizeData.startX)
    ));
    const height = Math.min(maxHeight, Math.max(
      minHeight,
      this.resizeData.startHeight + (event.clientY - this.resizeData.startY)
    ));
    this.setState({
      windowSize: {
        width: Math.round(width),
        height: Math.round(height)
      }
    });
  }

  handleResizeEnd() {
    window.removeEventListener('pointermove', this.handleResizeMove);
    window.removeEventListener('pointerup', this.handleResizeEnd);
    window.removeEventListener('pointercancel', this.handleResizeEnd);
    if (this.resizeData || this.state.isResizing) {
      this.resizeData = null;
      this.setState({ isResizing: false });
    }
  }

  getModalElement() {
    return this.viewerRef && this.viewerRef.closest ? this.viewerRef.closest('.modal') : null;
  }

  getMediaList() {
    const list = Array.isArray(this.props.mediaList) && this.props.mediaList.length
      ? this.props.mediaList
      : [ this.props.media ];
    if (!list.some(item => item && String(item.id) === String(this.props.media.id))) {
      return [ this.props.media ].concat(list);
    }
    return list;
  }

  getCurrentIndex() {
    const list = this.getMediaList();
    return list.findIndex(item => item && String(item.id) === String(this.props.media.id));
  }

  getAdjacentMedia(direction) {
    const list = this.getMediaList();
    if (list.length < 2) {
      return null;
    }
    const index = this.getCurrentIndex();
    if (index === -1) {
      return null;
    }
    return list[(index + direction + list.length) % list.length];
  }

  getFullscreenElement() {
    return document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.mozFullscreenElement ||
      null;
  }

  isNativeFullscreen() {
    const modal = this.getModalElement();
    return Boolean(modal && this.getFullscreenElement() === modal);
  }

  enterFallbackFullscreen() {
    this.setState({
      isFullscreen: true,
      isFallbackFullscreen: true,
      isResizing: false
    });
  }

  exitFullscreen() {
    if (this.isNativeFullscreen()) {
      const exit = document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.mozCancelFullScreen;
      if (exit) {
        try {
          const promise = exit.call(document);
          if (promise && promise.catch) {
            promise.catch(() => {});
          }
        } catch (error) {
          // ignore
        }
      }
    } else if (this.state.isFallbackFullscreen || this.state.isFullscreen) {
      this.setState({
        isFullscreen: false,
        isFallbackFullscreen: false
      });
    }
  }

  setViewerRef(element) {
    this.viewerRef = element;
  }

  getWindowStyle() {
    if (this.state.isFullscreen) {
      return null;
    }
    if (!this.state.windowSize) {
      return null;
    }
    return {
      width: `${this.state.windowSize.width}px`,
      height: `${this.state.windowSize.height}px`
    };
  }

  canPreview() {
    const media = this.props.media;
    if (!media || this.state.previewError) {
      return false;
    }
    if (media.source === 'upload') {
      return media.type === 'photo' || media.type === 'video';
    }
    return isDirectMediaUrl(media.externalUrl, media.type);
  }

  renderExternalFallback() {
    const { media } = this.props;
    return (
      <div className='flight-media-viewer-external'>
        <div className='flight-media-viewer-external-icon' aria-hidden='true'>↗</div>
        <div className='flight-media-viewer-external-title'>External media link</div>
        <div className='flight-media-viewer-external-url'>{media.externalUrl}</div>
        <a
          className='flight-media-viewer-external-link'
          href={media.externalUrl}
          target='_blank'
          rel='noopener noreferrer'
        >
          Open external link
        </a>
      </div>
    );
  }

  renderPreview() {
    const { media } = this.props;
    if (this.canPreview()) {
      if (media.type === 'photo') {
        return (
          <img
            key={`photo-${media.id}`}
            className='flight-media-viewer-preview'
            src={media.url}
            alt={media.title || 'Flight media'}
            onError={() => this.setState({ previewError: true })}
          />
        );
      }
      if (media.type === 'video') {
        return (
          <video
            key={`video-${media.id}`}
            className='flight-media-viewer-preview'
            src={media.url}
            controls={true}
            preload='metadata'
            playsInline={true}
            onError={() => this.setState({ previewError: true })}
          />
        );
      }
    }

    if (media.source === 'external') {
      return this.renderExternalFallback();
    }

    if (media.type === 'file') {
      return (
        <div className='flight-media-viewer-external'>
          <div className='flight-media-viewer-external-icon' aria-hidden='true'>▤</div>
          <div className='flight-media-viewer-external-title'>
            {media.fileName || media.title || 'Media file'}
          </div>
          <a
            className='flight-media-viewer-external-link'
            href={media.url}
            target='_blank'
            rel='noopener noreferrer'
          >
            Open file
          </a>
        </div>
      );
    }

    return this.renderExternalFallback();
  }

  renderInfoContent() {
    const { media, linkedNotes, onOpenNote } = this.props;
    return (
      <React.Fragment>
        {media.source === 'external' && (
          <div className='flight-media-viewer-link-row'>
            <a
              href={media.externalUrl}
              target='_blank'
              rel='noopener noreferrer'
            >
              Open external link
            </a>
          </div>
        )}
        {media.caption && (
          <div className='flight-media-viewer-caption'>{media.caption}</div>
        )}
        {this.renderMetadata()}
        {linkedNotes && linkedNotes.length > 0 && (
          <div className='flight-media-viewer-notes'>
            <div className='flight-media-viewer-notes-title'>Linked to notes</div>
            <div className='flight-media-linked-notes'>
              {linkedNotes.map(note => (
                <button
                  type='button'
                  className='flight-media-linked-note'
                  key={note.id}
                  onClick={() => onOpenNote(note.id)}
                >
                  Note {note.number}{note.title ? `: ${note.title}` : ''}
                </button>
              ))}
            </div>
          </div>
        )}
      </React.Fragment>
    );
  }

  renderMetadata() {
    const { media } = this.props;
    const rows = [];
    rows.push(['Type', getTypeLabel(media.type)]);
    rows.push(['Source', media.source === 'external' ? 'External link' : 'Uploaded file']);
    if (media.source === 'upload' && media.sizeBytes) {
      rows.push(['Size', formatByteSize(media.sizeBytes)]);
    }
    if (media.fileName) {
      rows.push(['File', media.fileName]);
    }
    if (media.takenAt) {
      rows.push(['Taken', formatMediaDate(media.takenAt)]);
    }
    if (media.gpsLat !== null && media.gpsLat !== undefined &&
      media.gpsLng !== null && media.gpsLng !== undefined
    ) {
      let gpsText = `${Number(media.gpsLat).toFixed(5)}, ${Number(media.gpsLng).toFixed(5)}`;
      if (media.gpsAltitude !== null && media.gpsAltitude !== undefined) {
        gpsText += ` · ${Math.round(Number(media.gpsAltitude))} m`;
      }
      rows.push(['GPS', gpsText]);
    }

    return (
      <div className='flight-media-viewer-meta'>
        {rows.map(([label, value]) => (
          <div className='flight-media-viewer-meta-row' key={label}>
            <span className='flight-media-viewer-meta-label'>{label}</span>
            <span className='flight-media-viewer-meta-value'>{value}</span>
          </div>
        ))}
      </div>
    );
  }

  renderCounter() {
    const list = this.getMediaList();
    const currentIndex = this.getCurrentIndex();
    if (list.length < 2 || currentIndex === -1) {
      return null;
    }
    return (
      <span className='flight-media-viewer-counter'>
        {currentIndex + 1} / {list.length}
      </span>
    );
  }

  renderDownloadButton() {
    const { media } = this.props;
    const downloadUrl = getMediaDownloadUrl(media);
    if (!downloadUrl) {
      return null;
    }
    const isExternal = media.source === 'external';
    return (
      <a
        className='flight-media-viewer-download-button'
        href={downloadUrl}
        download={isExternal ? getMediaDownloadName(media) : (media.fileName || undefined)}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        title='Download media'
      >
        Download
      </a>
    );
  }

  renderFullscreenButton() {
    const isFullscreen = this.state.isFullscreen;
    return (
      <button
        type='button'
        className='flight-media-viewer-fullscreen-button'
        title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        onClick={this.handleFullscreenToggle}
      >
        {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
      </button>
    );
  }

  renderHeaderActions() {
    return (
      <React.Fragment>
        {this.renderCounter()}
        {this.renderDownloadButton()}
        {this.renderFullscreenButton()}
      </React.Fragment>
    );
  }

  renderInfoPanel() {
    const isInfoPinned = this.state.isInfoPinned;
    return (
      <div
        className={'flight-media-viewer-info-wrap' + (isInfoPinned ? ' x-open' : '')}
      >
        <button
          type='button'
          className='flight-media-viewer-info-button'
          title='Media information'
          aria-label='Media information'
          aria-expanded={isInfoPinned}
          onClick={this.handleInfoToggle}
        >
          ⓘ
        </button>
        <div className='flight-media-viewer-info-panel' role='tooltip'>
          <div className='flight-media-viewer-info-panel-inner'>
            {this.renderInfoContent()}
          </div>
        </div>
      </div>
    );
  }

  render() {
    const { media, onClose } = this.props;
    const list = this.getMediaList();
    const hasMultiple = list.length > 1;
    const isFullscreen = this.state.isFullscreen;
    const modalClassName = 'flight-media-viewer-modal' +
      (this.state.windowSize ? ' x-custom-size' : '') +
      (this.state.isFullscreen ? ' x-fullscreen' : '') +
      (this.state.isResizing ? ' x-resizing' : '');

    return (
      <Modal
        title={media.title || 'Media'}
        onClose={onClose}
        onEscape={this.handleEscape}
        className={modalClassName}
        style={this.getWindowStyle()}
        headerActions={this.renderHeaderActions()}
      >
        <div className='flight-media-viewer' ref={this.setViewerRef}>
          {isFullscreen && (
            <button
              type='button'
              className='flight-media-viewer-overlay-close'
              title='Close'
              aria-label='Close'
              onClick={onClose}
            >
              ×
            </button>
          )}

          {isFullscreen && (
            <div className='flight-media-viewer-toolbar'>
              <div className='flight-media-viewer-toolbar-actions'>
                {this.renderCounter()}
                {this.renderInfoPanel()}
                {this.renderDownloadButton()}
                {this.renderFullscreenButton()}
              </div>
            </div>
          )}

          <div className='flight-media-viewer-preview-wrap'>
            {this.renderPreview()}
            {hasMultiple && (
              <React.Fragment>
                <button
                  type='button'
                  className='flight-media-viewer-nav x-prev'
                  aria-label='Previous media'
                  title='Previous media'
                  onClick={this.handlePrevious}
                >
                  ‹
                </button>
                <button
                  type='button'
                  className='flight-media-viewer-nav x-next'
                  aria-label='Next media'
                  title='Next media'
                  onClick={this.handleNext}
                >
                  ›
                </button>
              </React.Fragment>
            )}
          </div>

          {!isFullscreen && (
            <div className='flight-media-viewer-details'>
              {this.renderInfoContent()}
            </div>
          )}

          {!isFullscreen && (
            <div
              className='flight-media-viewer-resize-handle'
              role='separator'
              aria-label='Resize media viewer'
              title='Drag to resize'
              onPointerDown={this.handleResizeStart}
            />
          )}
        </div>
      </Modal>
    );
  }
}


FlightMediaViewer.defaultProps = {
  linkedNotes: [],
  mediaList: null,
  onOpenNote: null,
  onSelectMedia: null
};

FlightMediaViewer.propTypes = {
  linkedNotes: arrayOf(object),
  media: object.isRequired,
  mediaList: arrayOf(object),
  onClose: func.isRequired,
  onOpenNote: func,
  onSelectMedia: func
};
