/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import FlightNoteModal from '../../src/components/flight-views/flight-note-modal';
import mediaService from '../../src/services/media-service';


describe('FlightNoteModal component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  const baseProps = {
    flightId: 5,
    pointIndex: 1,
    initialTitle: 'First note',
    initialText: 'First text',
    initialAttachments: [],
    isEditing: true,
    onSave: () => Promise.resolve(),
    onClose: () => {}
  };

  it('resets draft fields when the modal is switched to another note', async () => {
    const { container, rerender } = render(<FlightNoteModal {...baseProps}/>);
    const titleInput = container.querySelector('#flight-note-title-input');
    const textInput = container.querySelector('#flight-note-text-input');
    expect(titleInput.value).to.equal('First note');
    expect(textInput.value).to.equal('First text');

    fireEvent.change(titleInput, { target: { value: 'Edited title' } });
    fireEvent.change(textInput, { target: { value: 'Edited text' } });
    expect(titleInput.value).to.equal('Edited title');

    rerender(
      <FlightNoteModal
        {...baseProps}
        pointIndex={2}
        initialTitle='Second note'
        initialText='Second text'
      />
    );
    await Promise.resolve();

    expect(container.querySelector('#flight-note-title-input').value).to.equal('Second note');
    expect(container.querySelector('#flight-note-text-input').value).to.equal('Second text');
  });

  it('ignores uploads that complete after switching to another flight', async () => {
    let resolveUpload;
    const uploadStub = Sinon.stub(mediaService, 'uploadFile').returns(new Promise(resolve => {
      resolveUpload = resolve;
    }));
    const onMediaAdded = Sinon.spy();
    const { container, rerender } = render(
      <FlightNoteModal
        {...baseProps}
        pointIndex={null}
        isEditing={false}
        initialTitle=''
        initialText=''
        onMediaAdded={onMediaAdded}
      />
    );
    const input = container.querySelector('.media-upload-input');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [ { name: 'a.jpg', size: 10, type: 'image/jpeg' } ]
    });
    fireEvent.change(input);
    expect(uploadStub.calledOnce).to.be.true;
    expect(uploadStub.firstCall.args[0]).to.equal(5);

    rerender(
      <FlightNoteModal
        {...baseProps}
        flightId={7}
        pointIndex={null}
        isEditing={false}
        initialTitle=''
        initialText=''
        onMediaAdded={onMediaAdded}
      />
    );
    resolveUpload({
      media: { id: 9, title: 'a.jpg', type: 'photo' },
      quota: { usedBytes: 10 }
    });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(onMediaAdded.called).to.be.false;
  });
});
