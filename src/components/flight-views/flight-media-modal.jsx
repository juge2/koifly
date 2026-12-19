import React from 'react';
import { func, object, oneOf, string } from 'prop-types';
import Button from '../common/buttons/button';
import LocationPickerMap from '../common/maps/location-picker-map';
import Modal from '../common/modal';
import mediaService from '../../services/media-service';
import {
  MEDIA_TYPES,
  buildFlightDateTimeLocal,
  normalizeExternalMediaUrl
} from '../../utils/media';

require('./flight-media.less');


function toDateTimeLocal(value) {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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


function numberOrEmpty(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}


const EXTRACT_DEBOUNCE_MS = 450;


export default class FlightMediaModal extends React.Component {
  constructor(props) {
    super(props);
    const media = props.media || {};
    const initialTakenAt = toDateTimeLocal(media.takenAt);
    const flightTakenAt = buildFlightDateTimeLocal(props.flightDate, props.flightTime);
    const shouldProposeFlightTime = Boolean(
      media.id &&
      media.type === 'photo' &&
      !initialTakenAt &&
      flightTakenAt
    );
    this.state = {
      externalUrl: media.externalUrl || '',
      type: media.type || 'photo',
      title: media.title || '',
      caption: media.caption || '',
      gpsLat: numberOrEmpty(media.gpsLat),
      gpsLng: numberOrEmpty(media.gpsLng),
      gpsAltitude: numberOrEmpty(media.gpsAltitude),
      takenAt: initialTakenAt || (shouldProposeFlightTime ? flightTakenAt : ''),
      isTakenAtProposed: shouldProposeFlightTime,
      previewFailed: false,
      extractMessage: null,
      isSaving: false,
      error: null
    };

    this.extractTimer = null;
    this.extractRequestId = 0;
    this.isUnmounted = false;
    this.handleFieldChange = this.handleFieldChange.bind(this);
    this.handleMapPick = this.handleMapPick.bind(this);
    this.handleSave = this.handleSave.bind(this);
  }

  componentDidMount() {
    if (!this.isExternalMode() || this.state.type !== 'photo') {
      return;
    }
    const externalUrl = normalizeExternalMediaUrl(this.state.externalUrl);
    if (!externalUrl) {
      return;
    }
    const hasTakenAt = Boolean(this.state.takenAt);
    const hasGps = Boolean(
      this.state.gpsLat.trim() && this.state.gpsLng.trim()
    );
    if (!hasTakenAt && !hasGps) {
      this.scheduleExtraction(externalUrl);
    }
  }

  componentWillUnmount() {
    this.isUnmounted = true;
    this.invalidateExtraction();
  }

  handleFieldChange(event) {
    const name = event.target.name;
    const changes = { [name]: event.target.value };
    if (name === 'takenAt') {
      changes.isTakenAtProposed = false;
    }
    if (name === 'externalUrl' || name === 'type') {
      if (name === 'externalUrl') {
        changes.previewFailed = false;
      }
      this.invalidateExtraction();
      this.setState(changes, () => {
        if (this.isExternalMode() && this.state.type === 'photo') {
          this.scheduleExtraction(this.state.externalUrl);
        } else {
          this.setState({ extractMessage: null });
        }
      });
      return;
    }
    this.setState(changes);
  }

  handleMapPick(coords) {
    if (!coords) {
      return;
    }
    this.setState({
      gpsLat: String(coords.lat),
      gpsLng: String(coords.lng)
    });
  }

  handleSave(event) {
    if (event) {
      event.preventDefault();
    }
    if (this.state.isSaving) {
      return;
    }

    const {
      externalUrl,
      type,
      title,
      caption,
      gpsLat,
      gpsLng,
      gpsAltitude,
      takenAt
    } = this.state;

    const latText = gpsLat.trim();
    const lngText = gpsLng.trim();
    const altText = gpsAltitude.trim();
    if ((latText && !lngText) || (!latText && lngText)) {
      this.setState({ error: 'Latitude and longitude must be provided together.' });
      return;
    }

    const data = {
      type,
      title: title.trim(),
      caption: caption.trim(),
      gpsLat: latText ? Number(latText) : null,
      gpsLng: lngText ? Number(lngText) : null,
      gpsAltitude: altText ? Number(altText) : null,
      takenAt: takenAt ? new Date(takenAt).toISOString() : null
    };
    if (this.props.mode === 'external' ||
      (this.props.media && this.props.media.source === 'external')
    ) {
      data.externalUrl = externalUrl.trim();
    }

    this.setState({ isSaving: true, error: null });
    Promise
      .resolve(this.props.onSave(data))
      .then(() => {
        this.setState({ isSaving: false });
        this.props.onClose();
      })
      .catch(error => {
        this.setState({
          isSaving: false,
          error: error && error.message ? error.message : 'Couldn\'t save media.'
        });
      });
  }

  isExternalMode() {
    const { media, mode } = this.props;
    return mode === 'external' || Boolean(media && media.source === 'external');
  }

  invalidateExtraction() {
    if (this.extractTimer) {
      clearTimeout(this.extractTimer);
      this.extractTimer = null;
    }
    this.extractRequestId += 1;
  }

  scheduleExtraction(rawUrl) {
    this.invalidateExtraction();
    const externalUrl = normalizeExternalMediaUrl(rawUrl);
    this.setState({ extractMessage: null });
    if (!externalUrl) {
      return;
    }
    this.extractTimer = setTimeout(() => {
      this.extractTimer = null;
      this.extractMetadataForUrl(externalUrl);
    }, EXTRACT_DEBOUNCE_MS);
  }

  extractMetadataForUrl(externalUrl) {
    const requestId = ++this.extractRequestId;
    this.setState({ extractMessage: 'Reading EXIF from link...' });
    Promise
      .resolve(mediaService.extractExternalMetadata(externalUrl))
      .then(response => {
        if (this.isUnmounted || requestId !== this.extractRequestId) {
          return;
        }
        const metadata = response && response.metadata ? response.metadata : {};
        const changes = {};
        const found = [];

        if (metadata.takenAt) {
          changes.takenAt = toDateTimeLocal(metadata.takenAt);
          changes.isTakenAtProposed = false;
          found.push('capture time');
        }
        if (metadata.gpsLat !== null && metadata.gpsLat !== undefined &&
          metadata.gpsLng !== null && metadata.gpsLng !== undefined
        ) {
          changes.gpsLat = String(metadata.gpsLat);
          changes.gpsLng = String(metadata.gpsLng);
          if (metadata.gpsAltitude !== null && metadata.gpsAltitude !== undefined) {
            changes.gpsAltitude = String(metadata.gpsAltitude);
          }
          found.push('GPS position');
        }

        changes.extractMessage = found.length
          ? `EXIF extracted: ${found.join(', ')}. Save to keep these values.`
          : 'No EXIF metadata found in the linked file.';
        this.setState(changes);
      })
      .catch(() => {
        if (this.isUnmounted || requestId !== this.extractRequestId) {
          return;
        }
        this.setState({
          extractMessage: 'EXIF metadata is not available from this link.'
        });
      });
  }

  render() {
    const { media, mode } = this.props;
    const isExternal = this.isExternalMode();
    const modalTitle = mode === 'external'
      ? 'Add external media link'
      : 'Edit media';
    const {
      externalUrl,
      type,
      title,
      caption,
      gpsLat,
      gpsLng,
      gpsAltitude,
      takenAt,
      isTakenAtProposed,
      previewFailed,
      extractMessage,
      isSaving,
      error
    } = this.state;
    const trimmedExternalUrl = isExternal ? externalUrl.trim() : '';
    const showPreview = Boolean(
      isExternal &&
      type === 'photo' &&
      normalizeExternalMediaUrl(trimmedExternalUrl)
    );

    return (
      <Modal title={modalTitle} onClose={this.props.onClose}>
        <div className='flight-media-modal'>
          {error && (
            <div className='flight-media-modal-error' role='alert'>{error}</div>
          )}

          {isExternal && (
            <div className='flight-media-modal-field'>
              <label htmlFor='flight-media-external-url'>External link*</label>
              <input
                id='flight-media-external-url'
                name='externalUrl'
                type='url'
                value={externalUrl}
                placeholder='https://drive.google.com/...'
                required={true}
                onChange={this.handleFieldChange}
              />
              <span className='flight-media-modal-hint'>
                Use a public/shared link. Links do not count against disk quota.
              </span>
            </div>
          )}

          {showPreview && (
            <div className='flight-media-modal-preview'>
              {previewFailed ? (
                <span className='flight-media-modal-preview-fallback'>
                  Preview not available for this link.
                </span>
              ) : (
                <img
                  key={trimmedExternalUrl}
                  className='flight-media-modal-preview-image'
                  src={trimmedExternalUrl}
                  alt=''
                  referrerPolicy='no-referrer'
                  onError={() => this.setState({ previewFailed: true })}
                />
              )}
            </div>
          )}

          {isExternal && type === 'photo' && extractMessage && (
            <div className='flight-media-modal-extract-message' role='status'>
              {extractMessage}
            </div>
          )}

          <div className='flight-media-modal-row'>
            <div className='flight-media-modal-field'>
              <label htmlFor='flight-media-type'>Type</label>
              <select
                id='flight-media-type'
                name='type'
                value={type}
                onChange={this.handleFieldChange}
              >
                {MEDIA_TYPES.map(mediaType => (
                  <option key={mediaType} value={mediaType}>
                    {getTypeLabel(mediaType)}
                  </option>
                ))}
              </select>
            </div>
            <div className='flight-media-modal-field'>
              <label htmlFor='flight-media-title'>Title</label>
              <input
                id='flight-media-title'
                name='title'
                type='text'
                maxLength={200}
                value={title}
                placeholder='e.g. Landing field'
                onChange={this.handleFieldChange}
              />
            </div>
          </div>

          <div className='flight-media-modal-field'>
            <label htmlFor='flight-media-caption'>Caption</label>
            <textarea
              id='flight-media-caption'
              name='caption'
              rows={3}
              maxLength={5000}
              value={caption}
              placeholder='Optional description or story'
              onChange={this.handleFieldChange}
            />
          </div>

          <div className='flight-media-modal-field'>
            <label htmlFor='flight-media-taken-at'>Taken at (optional)</label>
            <input
              id='flight-media-taken-at'
              name='takenAt'
              type='datetime-local'
              value={takenAt}
              onChange={this.handleFieldChange}
            />
            {isTakenAtProposed && (
              <span className='flight-media-modal-suggestion'>
                Proposed from the flight date/time because this photo has no EXIF capture time.
              </span>
            )}
          </div>

          <div className='flight-media-modal-coords'>
            <div className='flight-media-modal-field'>
              <label htmlFor='flight-media-lat'>GPS latitude</label>
              <input
                id='flight-media-lat'
                name='gpsLat'
                type='number'
                step='any'
                min={-90}
                max={90}
                value={gpsLat}
                placeholder='e.g. 46.8523'
                onChange={this.handleFieldChange}
              />
            </div>
            <div className='flight-media-modal-field'>
              <label htmlFor='flight-media-lng'>GPS longitude</label>
              <input
                id='flight-media-lng'
                name='gpsLng'
                type='number'
                step='any'
                min={-180}
                max={180}
                value={gpsLng}
                placeholder='e.g. 8.1234'
                onChange={this.handleFieldChange}
              />
            </div>
            <div className='flight-media-modal-field'>
              <label htmlFor='flight-media-alt'>GPS altitude (m)</label>
              <input
                id='flight-media-alt'
                name='gpsAltitude'
                type='number'
                step='any'
                value={gpsAltitude}
                placeholder='Optional'
                onChange={this.handleFieldChange}
              />
            </div>
          </div>
          <div className='flight-media-modal-field'>
            <label>GPS point on map</label>
            <LocationPickerMap
              lat={gpsLat}
              lng={gpsLng}
              markerId={media ? media.id : 0}
              startCenter={this.props.startCoords}
              onChange={this.handleMapPick}
            />
            <span className='flight-media-modal-hint'>
              Click on the map or drag the marker to set the GPS point.
              Photos with EXIF GPS get coordinates automatically. Video GPS is not parsed.
            </span>
          </div>

          <div className='flight-media-modal-actions'>
            <Button
              caption='Cancel'
              buttonStyle='secondary'
              isFitContent={true}
              isAllScreens={true}
              isEnabled={!isSaving}
              onClick={this.props.onClose}
            />
            <Button
              caption={isSaving ? 'Saving...' : 'Save'}
              buttonStyle='primary'
              isFitContent={true}
              isAllScreens={true}
              isEnabled={!isSaving}
              onClick={this.handleSave}
            />
          </div>
        </div>
      </Modal>
    );
  }
}


FlightMediaModal.defaultProps = {
  flightDate: null,
  flightTime: null,
  media: null,
  mode: 'edit',
  startCoords: null
};

FlightMediaModal.propTypes = {
  flightDate: string,
  flightTime: string,
  media: object,
  mode: oneOf(['edit', 'external']),
  onClose: func.isRequired,
  onSave: func.isRequired,
  startCoords: object
};
