import React from 'react';
import { func, object, string } from 'prop-types';
import Button from '../common/buttons/button';
import FlightNotePointChip from './flight-note-point-chip';
import igcService from '../../services/igc-service';
import Label from '../common/section/label';
import MarkdownTextarea from '../common/inputs/markdown-textarea';
import ValidationError from '../common/section/validation-error';
import { createStatsCalculator } from '../../services/map-stats-service';
import {
  MAX_NOTE_TEXT_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
  addNoteSection,
  createNoteSection,
  parseNotes,
  removeNoteSection,
  reorderNoteSection,
  sortNotesByTrackTime
} from '../../utils/flight-notes';

require('./flight-notes-editor.less');


export default class FlightNotesEditor extends React.Component {
  constructor() {
    super();
    this.state = { dragIndex: null, overIndex: null };
    this.statsCalculator = createStatsCalculator();
    this.cachedIgc = null;
    this.cachedFlightPoints = null;
    this.dragIndex = null;
    this.dragSectionId = null;

    this.handleDragStart = this.handleDragStart.bind(this);
    this.handleDragOver = this.handleDragOver.bind(this);
    this.handleDragLeave = this.handleDragLeave.bind(this);
    this.handleDrop = this.handleDrop.bind(this);
    this.handleDragEnd = this.handleDragEnd.bind(this);
    this.handleAddNote = this.handleAddNote.bind(this);
  }

  handleDragStart(event, index, sectionId) {
    this.dragIndex = index;
    this.dragSectionId = sectionId;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      // Firefox needs data to be set for dragging to start.
      event.dataTransfer.setData('text/plain', String(index));
    }
    this.setState({ dragIndex: index, overIndex: null });
  }

  handleDragOver(event, index) {
    if (this.dragIndex === null || this.dragIndex === undefined) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.state.overIndex !== index) {
      this.setState({ overIndex: index });
    }
  }

  handleDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      this.setState({ overIndex: null });
    }
  }

  handleDrop(event, index) {
    event.preventDefault();
    const from = this.dragIndex;
    const sectionId = this.dragSectionId;
    this.dragIndex = null;
    this.dragSectionId = null;
    this.setState({ dragIndex: null, overIndex: null });

    if (from === null || from === undefined || from === index || !sectionId) {
      return;
    }
    this.props.onChange('notes', reorderNoteSection(this.getNotes(), sectionId, index));
  }

  handleDragEnd() {
    this.dragIndex = null;
    this.dragSectionId = null;
    this.setState({ dragIndex: null, overIndex: null });
  }

  handleAddNote() {
    this.props.onChange('notes', addNoteSection(this.props.notes, createNoteSection()));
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

  getPointRows(section) {
    if (section.pointIndex === null || section.pointIndex === undefined) {
      return null;
    }
    const flightPoints = this.getFlightPoints();
    if (!flightPoints || !flightPoints[section.pointIndex]) {
      return null;
    }
    return this.statsCalculator.getRows(flightPoints, section.pointIndex, {
      flightTime: this.props.flightTime,
      terrainProfile: this.props.terrainProfile
    });
  }

  getNotes() {
    return sortNotesByTrackTime(parseNotes(this.props.notes));
  }

  updateSection(sectionId, changes) {
    const notes = this.getNotes();
    const sections = notes.sections.map(section => (
      section.id === sectionId ? Object.assign({}, section, changes) : section
    ));
    this.props.onChange('notes', { version: notes.version, sections });
  }

  removeSection(sectionId) {
    this.props.onChange('notes', removeNoteSection(this.getNotes(), sectionId));
  }

  renderPointChip(section) {
    if (section.pointIndex === null || section.pointIndex === undefined) {
      return null;
    }
    return (
      <FlightNotePointChip
        rows={this.getPointRows(section)}
        pointIndex={section.pointIndex}
        fallbackTime={section.time}
      />
    );
  }

  renderSection(section, index, total) {
    const isCustom = section.pointIndex === null;
    const cardClassName = [
      'flight-notes-editor-card',
      this.state.dragIndex === index ? 'x-dragging' : '',
      this.state.overIndex === index && this.state.dragIndex !== index ? 'x-drop-target' : ''
    ].filter(Boolean).join(' ');

    return (
      <div
        className={cardClassName}
        key={section.id}
        onDragOver={event => this.handleDragOver(event, index)}
        onDragLeave={this.handleDragLeave}
        onDrop={event => this.handleDrop(event, index)}
      >
        <div className='flight-notes-editor-card-header'>
          <div className='flight-notes-editor-card-meta'>
            <span className={'flight-notes-editor-number' + (isCustom ? ' x-custom' : '')}>
              {index + 1}
            </span>
            {this.renderPointChip(section)}
          </div>
          <div className='flight-notes-editor-card-actions'>
            {isCustom && total > 1 && (
              <span
                className='flight-notes-editor-drag-handle'
                draggable='true'
                title='Drag to reorder note'
                aria-label={`Drag to reorder note ${index + 1}`}
                onDragStart={event => this.handleDragStart(event, index, section.id)}
                onDragEnd={this.handleDragEnd}
              >
                &#8801;
              </span>
            )}
            <button
              type='button'
              className='flight-notes-editor-remove'
              onClick={() => this.removeSection(section.id)}
            >
              Remove
            </button>
          </div>
        </div>

        <label
          className='flight-notes-editor-label'
          htmlFor={`flight-note-editor-title-${index}`}
        >
          Title (optional)
        </label>
        <input
          id={`flight-note-editor-title-${index}`}
          className='flight-notes-editor-title-input'
          type='text'
          value={section.title}
          maxLength={MAX_NOTE_TITLE_LENGTH}
          placeholder='e.g. Cloud street'
          onChange={event => this.updateSection(section.id, { title: event.target.value })}
          onFocus={this.props.onFocus}
          onBlur={this.props.onBlur}
        />

        <label
          className='flight-notes-editor-label'
          htmlFor={`flight-note-editor-text-${index}`}
        >
          Note (Markdown supported)
        </label>
        <MarkdownTextarea
          id={`flight-note-editor-text-${index}`}
          textareaClassName='flight-notes-editor-text-input'
          value={section.text}
          maxLength={MAX_NOTE_TEXT_LENGTH}
          onChange={value => this.updateSection(section.id, { text: value })}
          onFocus={this.props.onFocus}
          onBlur={this.props.onBlur}
        />
      </div>
    );
  }

  render() {
    const notes = this.getNotes();

    return (
      <div className='flight-notes-editor'>
        {!!this.props.errorMessage && (
          <ValidationError message={this.props.errorMessage}/>
        )}

        <Label>In-flight notes:</Label>

        <div className='flight-notes-editor-hint'>
          Markdown supported. Anchored notes are added by clicking a track point on the flight page.
        </div>

        {notes.sections.length ? (
          <div className='flight-notes-editor-cards'>
            {notes.sections.map((section, index) => this.renderSection(section, index, notes.sections.length))}
          </div>
        ) : (
          <div className='flight-notes-editor-empty'>No in-flight notes yet.</div>
        )}

        <div className='flight-notes-editor-add'>
          <Button
            caption='Add note'
            buttonStyle='secondary'
            isFitContent={true}
            isSmall={true}
            isAllScreens={true}
            onClick={this.handleAddNote}
          />
        </div>
      </div>
    );
  }
}


FlightNotesEditor.defaultProps = {
  errorMessage: null,
  flightTime: null,
  igc: null,
  notes: null,
  onBlur: null,
  onFocus: null,
  terrainProfile: null
};

FlightNotesEditor.propTypes = {
  errorMessage: string,
  flightTime: string,
  igc: string,
  notes: object,
  onBlur: func,
  onChange: func.isRequired,
  onFocus: func,
  terrainProfile: object
};
