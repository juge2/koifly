import React from 'react';
import { arrayOf, bool, func, object, string } from 'prop-types';
import CollapsibleSection from '../common/section/collapsible-section';
import FlightNotePointChip from './flight-note-point-chip';
import igcService from '../../services/igc-service';
import MarkdownContent from '../common/section/markdown-content';
import MediaAttachments from './media-attachments';
import { createStatsCalculator } from '../../services/map-stats-service';
import { parseNotes, sortNotesByTrackTime } from '../../utils/flight-notes';

require('./flight-notes.less');


export default class FlightNotes extends React.Component {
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
    if (this.props.onReorderNote) {
      this.props.onReorderNote(sectionId, index);
    }
  }

  handleDragEnd() {
    this.dragIndex = null;
    this.dragSectionId = null;
    this.setState({ dragIndex: null, overIndex: null });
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

  renderPointChip(section) {
    if (section.pointIndex === null || section.pointIndex === undefined) {
      return null;
    }

    const rows = this.getPointRows(section);
    const canJump = Boolean(rows && this.props.onJumpToPoint);
    return (
      <FlightNotePointChip
        rows={rows}
        pointIndex={section.pointIndex}
        fallbackTime={section.time}
        onClick={canJump ? () => this.props.onJumpToPoint(section.pointIndex) : null}
      />
    );
  }

  renderNote(section, index, total) {
    const chip = this.renderPointChip(section);
    const canEdit = this.props.canEdit;
    const showEdit = canEdit && this.props.onEditNote;
    const isCustom = section.pointIndex === null;
    const showDrag = isCustom && canEdit && this.props.onReorderNote && total > 1;
    const number = index + 1;
    const isAnchored = !isCustom;
    const canJumpFromNumber = isAnchored && this.props.onJumpToPoint && section.pointIndex !== null;

    const numberClassName = 'flight-note-number' +
      (isCustom ? ' x-custom' : '') +
      (canJumpFromNumber ? ' x-clickable' : '');
    const numberBadge = canJumpFromNumber ? (
      <button
        type='button'
        className={numberClassName}
        title='Jump to this point on the map'
        aria-label={`Jump to note point ${number}`}
        onClick={() => this.props.onJumpToPoint(section.pointIndex)}
      >
        {number}
      </button>
    ) : (
      <span className={numberClassName}>{number}</span>
    );

    const cardClassName = [
      'flight-note',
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
        {showEdit && (
          <button
            type='button'
            className='flight-note-edit-button'
            title='Edit note'
            aria-label={`Edit note ${number}`}
            onClick={() => this.props.onEditNote(section)}
          >
            <img src='/static/icons/edit.svg' alt=''/>
          </button>
        )}
        <div className='flight-note-content'>
          <div className='flight-note-header'>
            {numberBadge}
            {chip}
            {showDrag && (
              <span
                className='flight-note-drag-handle'
                draggable='true'
                title='Drag to reorder note'
                aria-label={`Drag to reorder note ${number}`}
                onDragStart={event => this.handleDragStart(event, index, section.id)}
                onDragEnd={this.handleDragEnd}
              >
                &#8801;
              </span>
            )}
          </div>
          {section.title && (
            <div className='flight-note-title'>{section.title}</div>
          )}
          <MarkdownContent text={section.text} className='flight-note-text'/>
          <MediaAttachments
            attachments={section.attachments}
            media={this.props.media}
            onOpenMedia={this.props.onOpenMedia}
          />
        </div>
      </div>
    );
  }

  render() {
    const notes = sortNotesByTrackTime(parseNotes(this.props.notes));
    const canEdit = this.props.canEdit;
    const actions = canEdit ? (
      <button
        type='button'
        className='flight-notes-add-button'
        onClick={this.props.onAddNote}
      >
        Add note
      </button>
    ) : null;

    let emptyText = 'No in-flight notes yet.';
    if (canEdit) {
      emptyText = this.props.igc
        ? 'No in-flight notes yet. Click a point on the track or use Add note.'
        : 'No in-flight notes yet. Use Add note.';
    }

    return (
      <CollapsibleSection
        {...this.props.sectionProps}
        title='In-flight notes'
        sectionKey='inflightNotes'
        actions={actions}
      >
        <div className='flight-notes'>
          {notes.sections.length
            ? notes.sections.map((section, index) => this.renderNote(section, index, notes.sections.length))
            : <div className='flight-notes-empty'>{emptyText}</div>}
        </div>
      </CollapsibleSection>
    );
  }
}


FlightNotes.defaultProps = {
  canEdit: false,
  flightTime: null,
  igc: null,
  media: null,
  notes: null,
  onAddNote: null,
  onEditNote: null,
  onJumpToPoint: null,
  onOpenMedia: null,
  onReorderNote: null,
  sectionProps: null,
  terrainProfile: null
};

FlightNotes.propTypes = {
  canEdit: bool,
  flightTime: string,
  igc: string,
  media: arrayOf(object),
  notes: object,
  onAddNote: func,
  onEditNote: func,
  onJumpToPoint: func,
  onOpenMedia: func,
  onReorderNote: func,
  sectionProps: object,
  terrainProfile: object
};
