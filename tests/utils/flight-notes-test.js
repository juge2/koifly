/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import {
  MAX_NOTE_ATTACHMENTS,
  MAX_NOTE_SECTIONS,
  MAX_NOTE_TEXT_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
  addNoteSection,
  createNoteSection,
  getNoteAttachmentMediaIds,
  getNotesForMedia,
  getNotesListSummary,
  parseNotes,
  removeMediaFromNoteAttachments,
  removeNoteSection,
  reorderNoteSection,
  serializeNotes,
  sortNotesByTrackTime,
  updateNoteSection,
  validateNotes
} from '../../src/utils/flight-notes';


describe('flight notes helpers', () => {
  it('parses null, legacy and JSON string values', () => {
    expect(parseNotes(null)).to.deep.equal({ version: 1, sections: [] });
    expect(parseNotes('not json')).to.deep.equal({ version: 1, sections: [] });
    expect(parseNotes('{"version":1,"sections":[]}')).to.deep.equal({ version: 1, sections: [] });

    const parsed = parseNotes(JSON.stringify({
      version: 1,
      sections: [ {
        id: 'n1',
        pointIndex: 12,
        time: '12:34:56',
        title: 'Cloud street',
        text: '**markdown**',
        attachments: [ { type: 'photo', url: 'https://example.com/photo.jpg' } ]
      } ]
    }));

    expect(parsed.sections).to.have.length(1);
    expect(parsed.sections[0]).to.deep.equal({
      id: 'n1',
      pointIndex: 12,
      time: '12:34:56',
      title: 'Cloud street',
      text: '**markdown**',
      attachments: [ { type: 'photo', url: 'https://example.com/photo.jpg' } ]
    });
  });

  it('tolerates malformed sections and gives missing/duplicate ids unique values', () => {
    const parsed = parseNotes({
      sections: [
        null,
        'text',
        { title: 'First' },
        { id: 'same', pointIndex: -1, title: 'Second' },
        { id: 'same', pointIndex: 'not-a-number', attachments: 'nope' }
      ]
    });

    expect(parsed.sections).to.have.length(3);
    expect(parsed.sections.map(section => section.id)).to.deep.equal([
      'note-3',
      'same',
      'same-5'
    ]);
    expect(parsed.sections[0].pointIndex).to.equal(null);
    expect(parsed.sections[1].pointIndex).to.equal(null);
    expect(parsed.sections[2].attachments).to.deep.equal([]);
  });

  it('builds list summary fields from note sections', () => {
    expect(getNotesListSummary(null)).to.deep.equal({
      noteCount: 0,
      noteTitles: '',
      notesText: '',
      noteTitlesList: [],
      noteTextsList: []
    });

    const notes = {
      version: 1,
      sections: [
        { id: 'n1', title: ' Cloud street ', text: ' **smooth** ' },
        { id: 'n2', title: 'Landing', text: '' },
        { id: 'n3', title: '', text: 'Only text' },
        { id: 'n4', title: '  ', text: '  ' }
      ]
    };

    expect(getNotesListSummary(notes)).to.deep.equal({
      noteCount: 4,
      noteTitles: 'Cloud street\nLanding',
      notesText: 'Cloud street\n**smooth**\n\nLanding\n\nOnly text',
      noteTitlesList: ['Cloud street', 'Landing'],
      noteTextsList: ['Cloud street\n**smooth**', 'Landing', 'Only text']
    });
  });

  it('creates, appends and serializes note sections, dropping empty ones', () => {
    const section = createNoteSection({
      pointIndex: 4,
      time: '10:00:01',
      title: '',
      text: 'Landed here'
    });
    expect(section.id).to.be.a('string');
    expect(section.attachments).to.deep.equal([]);

    const notes = addNoteSection({ version: 1, sections: [] }, section);
    notes.sections.push(createNoteSection());

    const serialized = serializeNotes(notes);
    expect(serialized.version).to.equal(1);
    expect(serialized.sections).to.have.length(1);
    expect(serialized.sections[0]).to.deep.equal(section);
  });

  it('updates a section while keeping its id, anchor and attachments', () => {
    const notes = {
      version: 1,
      sections: [ createNoteSection({
        id: 'n1',
        pointIndex: 4,
        time: '10:00:01',
        title: 'Old title',
        text: 'Old text',
        attachments: [ { type: 'photo', url: 'https://example.com/p.jpg' } ]
      }) ]
    };

    const updated = updateNoteSection(notes, 'n1', {
      title: 'New title',
      text: 'New text'
    });

    expect(updated.sections).to.have.length(1);
    expect(updated.sections[0]).to.include({
      id: 'n1',
      pointIndex: 4,
      time: '10:00:01',
      title: 'New title',
      text: 'New text'
    });
    expect(updated.sections[0].attachments).to.deep.equal([
      { type: 'photo', url: 'https://example.com/p.jpg' }
    ]);
  });

  it('orders anchored notes by track time while custom notes stay movable', () => {
    const notes = {
      version: 1,
      sections: [
        { id: 'late', pointIndex: 50, time: '11:00:00', title: 'Late', text: 'B' },
        { id: 'custom-1', pointIndex: null, title: 'Custom one', text: 'C1' },
        { id: 'early', pointIndex: 10, time: '10:00:00', title: 'Early', text: 'A' },
        { id: 'custom-2', pointIndex: null, title: 'Custom two', text: 'C2' }
      ]
    };

    const ordered = sortNotesByTrackTime(notes);
    expect(ordered.sections.map(section => section.id))
      .to.deep.equal(['early', 'custom-1', 'late', 'custom-2']);

    const movedToTop = reorderNoteSection(ordered, 'custom-1', 0);
    expect(movedToTop.sections.map(section => section.id))
      .to.deep.equal(['custom-1', 'early', 'late', 'custom-2']);

    const movedPastAnchored = reorderNoteSection(ordered, 'custom-1', 2);
    expect(movedPastAnchored.sections.map(section => section.id))
      .to.deep.equal(['early', 'late', 'custom-1', 'custom-2']);

    const unchanged = reorderNoteSection(ordered, 'custom-1', 1);
    expect(unchanged.sections.map(section => section.id))
      .to.deep.equal(['early', 'custom-1', 'late', 'custom-2']);
  });

  it('removes a note section and keeps the remaining order', () => {
    const notes = {
      version: 1,
      sections: [
        { id: 'late', pointIndex: 50, time: '11:00:00', title: 'Late', text: 'B' },
        { id: 'custom', pointIndex: null, title: 'Custom', text: 'C' },
        { id: 'early', pointIndex: 10, time: '10:00:00', title: 'Early', text: 'A' }
      ]
    };

    const remaining = removeNoteSection(notes, 'custom');
    expect(remaining.sections.map(section => section.id)).to.deep.equal(['early', 'late']);
  });

  it('validates note structure and limits', () => {
    expect(validateNotes(null)).to.equal(null);
    expect(validateNotes({ sections: [] })).to.equal(null);
    expect(validateNotes('{"sections":[]}')).to.equal(null);
    expect(validateNotes('bad json')).to.contain('format');
    expect(validateNotes([])).to.contain('object');
    expect(validateNotes({ sections: 'nope' })).to.contain('list');
    expect(validateNotes({ sections: [ null ] })).to.contain('object');

    expect(validateNotes({
      sections: [ { title: 'x'.repeat(MAX_NOTE_TITLE_LENGTH + 1) } ]
    })).to.contain('title');
    expect(validateNotes({
      sections: [ { text: 'x'.repeat(MAX_NOTE_TEXT_LENGTH + 1) } ]
    })).to.contain('text');
    expect(validateNotes({
      sections: [ { pointIndex: -1 } ]
    })).to.contain('point index');
    expect(validateNotes({
      sections: [ { pointIndex: 1.5 } ]
    })).to.contain('point index');
    expect(validateNotes({
      sections: [ { attachments: 'nope' } ]
    })).to.contain('attachments');
    expect(validateNotes({
      sections: [ { attachments: new Array(MAX_NOTE_ATTACHMENTS + 1).fill('a') } ]
    })).to.contain('attachments');
    expect(validateNotes({
      sections: new Array(MAX_NOTE_SECTIONS + 1).fill({})
    })).to.contain('sections');
  });
});


describe('flight notes media attachments', () => {
  it('finds notes linked to a media id in sorted note order', () => {
    const notes = {
      version: 1,
      sections: [
        { id: 'late', pointIndex: 20, time: '11:00:00', title: 'Late', text: 'B', attachments: [ '5' ] },
        { id: 'early', pointIndex: 10, time: '10:00:00', title: 'Early', text: 'A', attachments: ['5', '6'] },
        { id: 'custom', pointIndex: null, time: null, title: 'Custom', text: 'C', attachments: [] }
      ]
    };

    expect(getNotesForMedia(notes, 5)).to.deep.equal([
      { id: 'early', number: 1, title: 'Early' },
      { id: 'late', number: 2, title: 'Late' }
    ]);
    expect(getNotesForMedia(notes, '6')).to.have.length(1);
    expect(getNotesForMedia(notes, 99)).to.deep.equal([]);
  });

  it('removes only the deleted media id from note attachments', () => {
    const notes = {
      version: 1,
      sections: [ {
        id: 'n1',
        title: 'Note',
        text: 'Text',
        attachments: ['5', '6', { type: 'legacy', url: 'https://example.com/a.jpg' }]
      } ]
    };

    const updated = removeMediaFromNoteAttachments(notes, '5');
    expect(updated.sections[0].attachments).to.deep.equal([
      '6',
      { type: 'legacy', url: 'https://example.com/a.jpg' }
    ]);
    expect(getNoteAttachmentMediaIds(notes.sections[0].attachments)).to.deep.equal(['5', '6']);
  });
});
