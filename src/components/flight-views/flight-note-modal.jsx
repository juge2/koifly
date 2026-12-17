import React from 'react';
import { bool, func, number, object, string } from 'prop-types';
import Button from '../common/buttons/button';
import igcService from '../../services/igc-service';
import MarkdownContent from '../common/section/markdown-content';
import MarkdownTextarea from '../common/inputs/markdown-textarea';
import Modal from '../common/modal';
import { createStatsCalculator } from '../../services/map-stats-service';
import { MAX_NOTE_TEXT_LENGTH, MAX_NOTE_TITLE_LENGTH } from '../../utils/flight-notes';

require('./flight-note-modal.less');


export default class FlightNoteModal extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      title: props.initialTitle || '',
      text: props.initialText || '',
      isSaving: false,
      saveError: null
    };
    this.statsCalculator = createStatsCalculator();
    this.cachedIgc = null;
    this.cachedFlightPoints = null;

    this.handleTitleChange = this.handleTitleChange.bind(this);
    this.handleSave = this.handleSave.bind(this);
    this.handleDelete = this.handleDelete.bind(this);
    this.handleClose = this.handleClose.bind(this);
  }

  handleTitleChange(event) {
    this.setState({ title: event.target.value });
  }

  handleClose() {
    if (this.state.isSaving) {
      return;
    }
    this.props.onClose();
  }

  handleSave() {
    const { title, text, isSaving } = this.state;
    if (isSaving || (!title.trim() && !text.trim())) {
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
        text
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
    const { title, text, isSaving, saveError } = this.state;
    const canSave = !isSaving && Boolean(title.trim() || text.trim());

    return (
      <Modal title={modalTitle} onClose={this.handleClose}>
        <div className='flight-note-modal'>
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

          {isReadOnly ? (
            <React.Fragment>
              {title.trim() && (
                <div className='flight-note-modal-readonly-title'>{title}</div>
              )}
              {text.trim() ? (
                <div className='flight-note-modal-readonly-text'>
                  <MarkdownContent text={text}/>
                </div>
              ) : (
                <div className='flight-note-modal-readonly-empty'>No note text.</div>
              )}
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

              <div className='flight-note-modal-actions'>
                {this.props.isEditing && this.props.onDelete && (
                  <Button
                    caption='Delete note'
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
                    caption={isSaving ? 'Saving...' : 'Save note'}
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
        </div>
      </Modal>
    );
  }
}


FlightNoteModal.defaultProps = {
  flightTime: null,
  igc: null,
  initialText: '',
  initialTime: null,
  initialTitle: '',
  isEditing: false,
  isReadOnly: false,
  onDelete: null,
  pointIndex: null,
  terrainProfile: null
};

FlightNoteModal.propTypes = {
  flightTime: string,
  igc: string,
  initialText: string,
  initialTime: string,
  initialTitle: string,
  isEditing: bool,
  isReadOnly: bool,
  onClose: func.isRequired,
  onDelete: func,
  onSave: func.isRequired,
  pointIndex: number,
  terrainProfile: object
};
