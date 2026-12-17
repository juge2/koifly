/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React, { useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import FlightNotes from '../../src/components/flight-views/flight-notes';
import FlightNotesEditor from '../../src/components/flight-views/flight-notes-editor';


describe('FlightNotes component', () => {
  afterEach(cleanup);

  it('renders a collapsible notes section with unanchored markdown notes', () => {
    const notes = {
      version: 1,
      sections: [ {
        id: 'n1',
        pointIndex: null,
        time: null,
        title: 'Overview',
        text: '**Great** day',
        attachments: []
      } ]
    };
    const { container, getByText } = render(<FlightNotes notes={notes}/>);

    expect(getByText('In-flight notes')).to.be.ok;
    expect(container.querySelector('.flight-note-title').textContent).to.equal('Overview');
    expect(container.querySelector('.flight-note-text strong').textContent).to.equal('Great');
    expect(container.querySelector('.flight-note-point-chip')).to.equal(null);
  });

  it('shows the add note action only when editing is allowed', () => {
    let added = 0;
    const { container, getByText, rerender } = render(
      <FlightNotes
        notes={null}
        canEdit={true}
        onAddNote={() => {
          added++;
        }}
      />
    );

    fireEvent.click(getByText('Add note'));
    expect(added).to.equal(1);

    rerender(<FlightNotes notes={null} canEdit={false}/>);
    expect(container.querySelector('.flight-notes-add-button')).to.equal(null);
  });

  it('shows a pen edit icon on the left for each note when editing is allowed', () => {
    const notes = {
      version: 1,
      sections: [ {
        id: 'n1',
        pointIndex: null,
        time: null,
        title: 'Overview',
        text: 'Text',
        attachments: []
      } ]
    };
    let editedNote = null;
    const { container, rerender } = render(
      <FlightNotes
        notes={notes}
        canEdit={true}
        onEditNote={note => {
          editedNote = note;
        }}
      />
    );

    const editButton = container.querySelector('.flight-note-edit-button');
    expect(editButton).to.be.ok;
    expect(editButton.getAttribute('aria-label')).to.equal('Edit note 1');
    expect(editButton.querySelector('img').getAttribute('src')).to.equal('/static/icons/edit.svg');
    fireEvent.click(editButton);
    expect(editedNote).to.deep.equal(notes.sections[0]);

    rerender(<FlightNotes notes={notes} canEdit={false}/>);
    expect(container.querySelector('.flight-note-edit-button')).to.equal(null);
  });

  it('numbers notes to match map markers and orders anchored notes by track time', () => {
    const notes = {
      version: 1,
      sections: [{
        id: 'later',
        pointIndex: 50,
        time: '11:00:00',
        title: 'Later',
        text: 'B',
        attachments: []
      }, {
        id: 'custom',
        pointIndex: null,
        time: null,
        title: 'Custom',
        text: 'C',
        attachments: []
      }, {
        id: 'earlier',
        pointIndex: 10,
        time: '10:00:00',
        title: 'Earlier',
        text: 'A',
        attachments: []
      }]
    };
    const { container } = render(<FlightNotes notes={notes}/>);

    const titles = Array.from(container.querySelectorAll('.flight-note-title')).map(el => el.textContent);
    const numbers = Array.from(container.querySelectorAll('.flight-note-number')).map(el => el.textContent);
    expect(titles).to.deep.equal(['Earlier', 'Custom', 'Later']);
    expect(numbers).to.deep.equal(['1', '2', '3']);
  });

  it('makes anchored marker numbers clickable to jump to the point', () => {
    const notes = {
      version: 1,
      sections: [ {
        id: 'anchored',
        pointIndex: 5,
        time: '10:00:00',
        title: 'Anchored',
        text: 'A',
        attachments: []
      } ]
    };
    let jumpedTo = null;
    const { container } = render(
      <FlightNotes
        notes={notes}
        onJumpToPoint={index => {
          jumpedTo = index;
        }}
      />
    );

    const numberButton = container.querySelector('.flight-note-number.x-clickable');
    expect(numberButton).to.be.ok;
    expect(numberButton.getAttribute('aria-label')).to.equal('Jump to note point 1');
    fireEvent.click(numberButton);
    expect(jumpedTo).to.equal(5);
  });

  it('offers drag handles for custom notes and reorders on drop', () => {
    const notes = {
      version: 1,
      sections: [{
        id: 'anchored',
        pointIndex: 5,
        time: '10:00:00',
        title: 'Anchored',
        text: 'A',
        attachments: []
      }, {
        id: 'custom',
        pointIndex: null,
        time: null,
        title: 'Custom',
        text: 'C',
        attachments: []
      }]
    };
    let reordered = null;
    const { container } = render(
      <FlightNotes
        notes={notes}
        canEdit={true}
        onReorderNote={(id, targetIndex) => {
          reordered = { id, targetIndex };
        }}
      />
    );

    const cards = Array.from(container.querySelectorAll('.flight-note'));
    expect(cards[0].querySelector('.flight-note-drag-handle')).to.equal(null);
    const handle = cards[1].querySelector('.flight-note-drag-handle');
    expect(handle).to.be.ok;
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: () => {}
    };
    fireEvent.dragStart(handle, { dataTransfer });
    fireEvent.dragOver(cards[0], { dataTransfer });
    fireEvent.drop(cards[0], { dataTransfer });
    expect(reordered).to.deep.equal({ id: 'custom', targetIndex: 0 });
  });
});


describe('FlightNotesEditor component', () => {
  afterEach(cleanup);

  it('adds, edits and removes note sections', () => {
    const originalNotes = {
      version: 1,
      sections: [ {
        id: 'n1',
        pointIndex: null,
        time: null,
        title: 'Old title',
        text: 'Old text',
        attachments: []
      } ]
    };
    let latestNotes = originalNotes;
    const Wrapper = () => {
      const [notes, setNotes] = useState(originalNotes);
      const handleChange = (name, value) => {
        expect(name).to.equal('notes');
        latestNotes = value;
        setNotes(value);
      };
      return <FlightNotesEditor notes={notes} onChange={handleChange}/>;
    };
    const { getByText, container } = render(<Wrapper/>);

    fireEvent.change(container.querySelector('.flight-notes-editor-title-input'), {
      target: { value: 'New title' }
    });
    expect(latestNotes.sections[0].title).to.equal('New title');

    fireEvent.change(container.querySelector('.flight-notes-editor-text-input'), {
      target: { value: 'New text' }
    });
    expect(latestNotes.sections[0].text).to.equal('New text');

    fireEvent.click(getByText('Add note'));
    expect(latestNotes.sections).to.have.length(2);
    expect(latestNotes.sections[1].pointIndex).to.equal(null);

    fireEvent.click(container.querySelector('.flight-notes-editor-remove'));
    expect(latestNotes.sections).to.have.length(1);
  });

  it('reorders notes by drag and drop in the edit view', () => {
    const originalNotes = {
      version: 1,
      sections: [{
        id: 'custom',
        pointIndex: null,
        time: null,
        title: 'Custom',
        text: 'C',
        attachments: []
      }, {
        id: 'early',
        pointIndex: 10,
        time: '10:00:00',
        title: 'Early',
        text: 'A',
        attachments: []
      }, {
        id: 'late',
        pointIndex: 50,
        time: '11:00:00',
        title: 'Late',
        text: 'B',
        attachments: []
      }]
    };
    let latestNotes = originalNotes;
    // eslint-disable-next-line react/no-multi-comp
    const Wrapper = () => {
      const [notes, setNotes] = useState(originalNotes);
      const handleChange = (name, value) => {
        latestNotes = value;
        setNotes(value);
      };
      return <FlightNotesEditor notes={notes} onChange={handleChange}/>;
    };
    const { container } = render(<Wrapper/>);
    const cards = Array.from(container.querySelectorAll('.flight-notes-editor-card'));
    const handle = cards[0].querySelector('.flight-notes-editor-drag-handle');
    expect(handle).to.be.ok;
    expect(cards[1].querySelector('.flight-notes-editor-drag-handle')).to.equal(null);
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: () => {}
    };
    fireEvent.dragStart(handle, { dataTransfer });
    fireEvent.dragOver(cards[2], { dataTransfer });
    fireEvent.drop(cards[2], { dataTransfer });
    expect(latestNotes.sections.map(section => section.title))
      .to.deep.equal(['Early', 'Late', 'Custom']);
  });

  it('shows validation errors', () => {
    const { getByText } = render(
      <FlightNotesEditor notes={null} errorMessage='Note text is too long' onChange={() => {}}/>
    );

    expect(getByText('Note text is too long')).to.be.ok;
  });
});
