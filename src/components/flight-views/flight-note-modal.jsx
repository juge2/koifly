import React from 'react';
import { arrayOf, bool, func, number, object, oneOfType, string } from 'prop-types';
import Button from '../common/buttons/button';
import igcService from '../../services/igc-service';
import MarkdownContent from '../common/section/markdown-content';
import MarkdownTextarea from '../common/inputs/markdown-textarea';
import MediaAttachments from './media-attachments';
import MediaUploader from './media-uploader';
import Modal from '../common/modal';
import mediaService from '../../services/media-service';
import { createStatsCalculator } from '../../services/map-stats-service';
import { MAX_NOTE_TEXT_LENGTH, MAX_NOTE_TITLE_LENGTH } from '../../utils/flight-notes';

require('./flight-note-modal.less');


export default class FlightNoteModal extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      title: props.initialTitle || '',
      text: props.initialText || '',
      attachments: Array.isArray(props.initialAttachments)
        ? props.initialAttachments.slice()
        : [],
      isSaving: false,
      saveError: null,
      showLinkForm: false,
      linkUrl: '',
      linkTitle: '',
      linkType: 'photo',
      isAddingLink: false,
      linkError: null
    };
    this.statsCalculator = createStatsCalculator();
    this.cachedIgc = null;
    this.cachedFlightPoints = null;

    this.handleTitleChange = this.handleTitleChange.bind(this);
    this.handleSave = this.handleSave.bind(this);
    this.handleDelete = this.handleDelete.bind(this);
    this.handleClose = this.handleClose.bind(this);
    this.handleUploaded = this.handleUploaded.bind(this);
    this.handleRemoveAttachment = this.handleRemoveAttachment.bind(this);
    this.handleToggleLinkForm = this.handleToggleLinkForm.bind(this);
    this.handleLinkFieldChange = this.handleLinkFieldChange.bind(this);
    this.handleAddLink = this.handleAddLink.bind(this);
    this.handleAttachExisting = this.handleAttachExisting.bind(this);
  }

  componentDidUpdate(prevProps) {
    if (this.getNoteIdentity(prevProps) !== this.getNoteIdentity(this.props)) {
      this.setState(this.getInitialDraftState(this.props));
    }
  }

  handleTitleChange(event) {
    this.setState({ title: event.target.value });
  }

  handleClose() {
    if (this.state.isSaving || this.state.isAddingLink) {
      return;
    }
    this.props.onClose();
  }

  handleSave() {
    const { title, text, attachments, isSaving } = this.state;
    if (isSaving || (!title.trim() && !text.trim() && !attachments.length)) {
      return;
    }

    const rows = this.getPointRows();
    const time = this.getPointTime(rows) || this.props.initialTime;
    this.setState({ isSaving: true, saveError: null });

    Promise
      .resolve(this.props.onSave({
        pointIndex: this.props.pointIndex === undefined ? null : this.props.pointIndex,
        time,
        title: title.trim(),
        text,
        attachments
      }))
      .then(() => {
        this.setState({ isSaving: false });
        this.props.onClose();
      })
      .catch(error => {
        this.setState({
          isSaving: false,
          saveError: error && error.message ? error.message : 'Couldn\'t save the note.'
        });
      });
  }

  handleDelete() {
    if (this.state.isSaving || !this.props.onDelete) {
      return;
    }
    this.setState({ isSaving: true, saveError: null });

    Promise
      .resolve(this.props.onDelete())
      .then(() => {
        this.setState({ isSaving: false });
        this.props.onClose();
      })
      .catch(error => {
        this.setState({
          isSaving: false,
          saveError: error && error.message ? error.message : 'Couldn\'t delete the note.'
        });
      });
  }

  handleUploaded(media, quota, uploadedFlightId) {
    if (uploadedFlightId !== undefined && uploadedFlightId !== null) {
      if (this.props.flightId === undefined || this.props.flightId === null ||
        String(uploadedFlightId) !== String(this.props.flightId)
      ) {
        return;
      }
    }
    if (this.props.onMediaAdded) {
      this.props.onMediaAdded(media, quota, uploadedFlightId);
    }
    if (!media) {
      return;
    }
    const id = String(media.id);
    this.setState(prevState => {
      if (prevState.attachments.indexOf(id) !== -1) {
        return null;
      }
      return { attachments: prevState.attachments.concat(id) };
    });
  }

  handleRemoveAttachment(index) {
    this.setState(prevState => ({
      attachments: prevState.attachments.filter((unused, itemIndex) => itemIndex !== index)
    }));
  }

  handleAttachExisting(mediaId) {
    const id = String(mediaId);
    this.setState(prevState => {
      if (prevState.attachments.some(attachment => (
        typeof attachment === 'string' && attachment === id
      ))) {
        return null;
      }
      return { attachments: prevState.attachments.concat(id) };
    });
  }

  handleToggleLinkForm() {
    this.setState(prevState => ({
      showLinkForm: !prevState.showLinkForm,
      linkError: null
    }));
  }

  handleLinkFieldChange(event) {
    this.setState({ [event.target.name]: event.target.value });
  }

  handleAddLink(event) {
    if (event) {
      event.preventDefault();
    }
    const { linkUrl, linkTitle, linkType, isAddingLink } = this.state;
    if (isAddingLink) {
      return;
    }
    if (!linkUrl.trim()) {
      this.setState({ linkError: 'External link is required.' });
      return;
    }
    const flightId = this.props.flightId;
    if (!flightId) {
      this.setState({ linkError: 'Flight is not saved yet.' });
      return;
    }

    this.setState({ isAddingLink: true, linkError: null });
    mediaService
      .addExternalMedia(flightId, {
        externalUrl: linkUrl.trim(),
        title: linkTitle.trim(),
        type: linkType
      })
      .then(response => {
        if (!this.props.flightId || String(this.props.flightId) !== String(flightId)) {
          return;
        }
        if (this.props.onMediaAdded) {
          this.props.onMediaAdded(response.media, response.quota, flightId);
        }
        const id = String(response.media.id);
        this.setState(prevState => ({
          attachments: prevState.attachments.indexOf(id) === -1
            ? prevState.attachments.concat(id)
            : prevState.attachments,
          isAddingLink: false,
          showLinkForm: false,
          linkUrl: '',
          linkTitle: '',
          linkType: 'photo',
          linkError: null
        }));
      })
      .catch(error => {
        if (!this.props.flightId || String(this.props.flightId) !== String(flightId)) {
          return;
        }
        this.setState({
          isAddingLink: false,
          linkError: error && error.message ? error.message : 'Couldn\'t add the link.'
        });
      });
  }

  getNoteIdentity(props) {
    return JSON.stringify({
      flightId: props.flightId === undefined ? null : props.flightId,
      pointIndex: props.pointIndex === undefined ? null : props.pointIndex,
      isEditing: Boolean(props.isEditing),
      initialTitle: props.initialTitle || '',
      initialText: props.initialText || '',
      initialTime: props.initialTime || null,
      initialAttachments: Array.isArray(props.initialAttachments)
        ? props.initialAttachments
        : []
    });
  }

  getInitialDraftState(props) {
    return {
      title: props.initialTitle || '',
      text: props.initialText || '',
      attachments: Array.isArray(props.initialAttachments)
        ? props.initialAttachments.slice()
        : [],
      isSaving: false,
      saveError: null,
      showLinkForm: false,
      linkUrl: '',
      linkTitle: '',
      linkType: 'photo',
      isAddingLink: false,
      linkError: null
    };
  }

  getFlightPoints() {
    if (!this.props.igc) {
      return null;
    }
    if (this.cachedIgc === this.props.igc) {
      return this.cachedFlightPoints;
    }

    this.cachedIgc = this.props.igc;
    try {
      this.cachedFlightPoints = igcService.getIgcTrackDetails(this.props.igc).flightPoints;
    } catch (error) {
      this.cachedFlightPoints = null;
    }
    return this.cachedFlightPoints;
  }

  getPointRows() {
    if (this.props.pointIndex === null || this.props.pointIndex === undefined) {
      return null;
    }
    const flightPoints = this.getFlightPoints();
    if (!flightPoints || !flightPoints[this.props.pointIndex]) {
      return null;
    }
    return this.statsCalculator.getRows(flightPoints, this.props.pointIndex, {
      flightTime: this.props.flightTime,
      terrainProfile: this.props.terrainProfile
    });
  }

  getPointTime(rows) {
    if (!rows || !rows.length) {
      return null;
    }
    const timeRow = rows.find(row => row.label === 'Local time') ||
      rows.find(row => row.label === 'Time (UTC)') ||
      rows[0];
    return timeRow ? timeRow.value : null;
  }

  renderAttachmentsEditor() {
    const { attachments, showLinkForm, linkUrl, linkTitle, linkType, isAddingLink, linkError } =
      this.state;
    const { flightId } = this.props;
    const disabled = this.state.isSaving;

    return (
      <div className='flight-note-modal-field'>
        <label>Attachments</label>
        {attachments.length > 0 ? (
          <MediaAttachments
            attachments={attachments}
            media={this.props.media}
            onOpenMedia={this.props.onOpenMedia}
            onRemove={this.handleRemoveAttachment}
            canRemove={true}
          />
        ) : (
          <div className='flight-note-modal-attachments-empty'>No attachments yet.</div>
        )}

        {this.props.media && this.props.media.length > 0 && (
          <div className='flight-note-modal-existing'>
            <div className='flight-note-modal-existing-label'>Link existing media</div>
            <div className='flight-note-modal-existing-list'>
              {this.props.media.map(item => {
                const id = String(item.id);
                const isAttached = attachments.some(attachment => (
                  typeof attachment === 'string' && attachment === id
                ));
                return (
                  <button
                    type='button'
                    className={'flight-note-modal-existing-item' + (isAttached ? ' x-attached' : '')}
                    key={item.id}
                    disabled={isAttached || disabled}
                    onClick={() => this.handleAttachExisting(item.id)}
                  >
                    {isAttached ? 'Attached: ' : '+ '}
                    {item.title || item.fileName || 'Media'}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className='flight-note-modal-attachments-controls'>
          {flightId ? (
            <MediaUploader
              flightId={flightId}
              isCompact={true}
              isDisabled={disabled}
              label='Upload media'
              onUploaded={this.handleUploaded}
            />
          ) : null}
          {flightId && (
            <button
              type='button'
              className='flight-note-modal-link-toggle'
              disabled={disabled}
              onClick={this.handleToggleLinkForm}
            >
              {showLinkForm ? 'Cancel link' : 'Add external link'}
            </button>
          )}
        </div>

        {showLinkForm && (
          <div className='flight-note-modal-link-form'>
            {linkError && (
              <div className='flight-note-modal-error' role='alert'>{linkError}</div>
            )}
            <div className='flight-note-modal-link-row'>
              <div className='flight-note-modal-link-field x-url'>
                <label htmlFor='flight-note-link-url'>Link URL</label>
                <input
                  id='flight-note-link-url'
                  name='linkUrl'
                  type='url'
                  value={linkUrl}
                  placeholder='https://...'
                  onChange={this.handleLinkFieldChange}
                />
              </div>
              <div className='flight-note-modal-link-field x-type'>
                <label htmlFor='flight-note-link-type'>Type</label>
                <select
                  id='flight-note-link-type'
                  name='linkType'
                  value={linkType}
                  onChange={this.handleLinkFieldChange}
                >
                  <option value='photo'>Photo</option>
                  <option value='video'>Video</option>
                  <option value='file'>File</option>
                </select>
              </div>
            </div>
            <div className='flight-note-modal-link-field'>
              <label htmlFor='flight-note-link-title'>Title (optional)</label>
              <input
                id='flight-note-link-title'
                name='linkTitle'
                type='text'
                maxLength={200}
                value={linkTitle}
                placeholder='e.g. Landing video'
                onChange={this.handleLinkFieldChange}
              />
            </div>
            <div className='flight-note-modal-link-actions'>
              <button
                type='button'
                className='flight-note-modal-link-add'
                disabled={isAddingLink}
                onClick={this.handleAddLink}
              >
                {isAddingLink ? 'Adding...' : 'Add link'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  render() {
    const rows = this.getPointRows();
    const pointTime = this.getPointTime(rows) || this.props.initialTime;
    const isReadOnly = this.props.isReadOnly;
    let modalTitle = 'In-flight note';
    if (!isReadOnly) {
      modalTitle = this.props.isEditing ? 'Edit in-flight note' : 'Add in-flight note';
    }
    if (this.props.pointIndex !== null && this.props.pointIndex !== undefined) {
      modalTitle = pointTime
        ? `${modalTitle} at ${pointTime}`
        : `${modalTitle} at track point`;
    }
    const { title, text, attachments, isSaving, saveError } = this.state;
    const canSave = !isSaving &&
      Boolean(title.trim() || text.trim() || attachments.length);
    let readOnlyText = null;
    if (text.trim()) {
      readOnlyText = (
        <div className='flight-note-modal-readonly-text'>
          <MarkdownContent text={text}/>
        </div>
      );
    } else if (!attachments.length) {
      readOnlyText = (
        <div className='flight-note-modal-readonly-empty'>No note text.</div>
      );
    }

    return (
      <Modal title={modalTitle} onClose={this.handleClose}>
        <div className='flight-note-modal'>
          {isReadOnly ? (
            <React.Fragment>
              {title.trim() && (
                <div className='flight-note-modal-readonly-title'>{title}</div>
              )}
              {readOnlyText}
              <MediaAttachments
                attachments={attachments}
                media={this.props.media}
                onOpenMedia={this.props.onOpenMedia}
              />
              <div className='flight-note-modal-actions'>
                <Button
                  caption='Close'
                  buttonStyle='secondary'
                  isFitContent={true}
                  isAllScreens={true}
                  onClick={this.handleClose}
                />
              </div>
            </React.Fragment>
          ) : (
            <React.Fragment>
              {saveError && (
                <div className='flight-note-modal-error' role='alert'>{saveError}</div>
              )}

              <div className='flight-note-modal-field'>
                <label htmlFor='flight-note-title-input'>Title (optional)</label>
                <input
                  id='flight-note-title-input'
                  type='text'
                  value={title}
                  maxLength={MAX_NOTE_TITLE_LENGTH}
                  placeholder='e.g. Cloud street'
                  onChange={this.handleTitleChange}
                />
              </div>

              <div className='flight-note-modal-field'>
                <label htmlFor='flight-note-text-input'>Note (Markdown supported)</label>
                <MarkdownTextarea
                  id='flight-note-text-input'
                  value={text}
                  maxLength={MAX_NOTE_TEXT_LENGTH}
                  onChange={value => this.setState({ text: value })}
                />
              </div>

              {text.trim() && (
                <div className='flight-note-modal-preview'>
                  <div className='flight-note-modal-preview-label'>Preview</div>
                  <MarkdownContent text={text}/>
                </div>
              )}

              {this.renderAttachmentsEditor()}

              <div className='flight-note-modal-actions'>
                {this.props.isEditing && this.props.onDelete && (
                  <Button
                    caption='Delete'
                    buttonStyle='warning'
                    isFitContent={true}
                    isAllScreens={true}
                    isEnabled={!isSaving}
                    onClick={this.handleDelete}
                  />
                )}
                <div className='flight-note-modal-actions-right'>
                  <Button
                    caption='Cancel'
                    buttonStyle='secondary'
                    isFitContent={true}
                    isAllScreens={true}
                    isEnabled={!isSaving}
                    onClick={this.handleClose}
                  />
                  <Button
                    caption={isSaving ? 'Saving...' : 'Save'}
                    buttonStyle='primary'
                    isFitContent={true}
                    isAllScreens={true}
                    isEnabled={canSave}
                    onClick={this.handleSave}
                  />
                </div>
              </div>
            </React.Fragment>
          )}

          {rows && (
            <div className='flight-note-modal-stats'>
              <div className='flight-note-modal-stats-title'>Point stats</div>
              <div className='flight-note-modal-stats-grid'>
                {rows.map(row => (
                  <div className='flight-note-modal-stat' key={row.label}>
                    <span className='flight-note-modal-stat-label'>{row.label}</span>
                    <span className='flight-note-modal-stat-value'>{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    );
  }
}


FlightNoteModal.defaultProps = {
  flightId: null,
  flightTime: null,
  igc: null,
  initialAttachments: [],
  initialText: '',
  initialTime: null,
  initialTitle: '',
  isEditing: false,
  isReadOnly: false,
  media: null,
  onDelete: null,
  onMediaAdded: null,
  onOpenMedia: null,
  pointIndex: null,
  terrainProfile: null
};

FlightNoteModal.propTypes = {
  flightId: number,
  flightTime: string,
  igc: string,
  initialAttachments: arrayOf(oneOfType([string, object])),
  initialText: string,
  initialTime: string,
  initialTitle: string,
  isEditing: bool,
  isReadOnly: bool,
  media: arrayOf(object),
  onClose: func.isRequired,
  onDelete: func,
  onMediaAdded: func,
  onOpenMedia: func,
  onSave: func.isRequired,
  pointIndex: number,
  terrainProfile: object
};
