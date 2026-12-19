/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import FlightMediaViewer from '../../src/components/flight-views/flight-media-viewer';


const makeMedia = (id, type, title) => ({
  id,
  type,
  source: 'upload',
  title: title || `Media ${id}`,
  fileName: `file-${id}.${type === 'video' ? 'mp4' : 'jpg'}`,
  url: `/api/media/${id}/file`,
  sizeBytes: 1024,
  gpsLat: 48.1,
  gpsLng: 11.2
});

const mediaList = [
  makeMedia(1, 'photo', 'First photo'),
  makeMedia(2, 'video', 'Second video'),
  makeMedia(3, 'photo', 'Third photo')
];


describe('FlightMediaViewer component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('uses a large modal and navigates previous/next including wrap-around and keyboard', () => {
    const selected = [];
    const closed = Sinon.spy();
    const { container, rerender } = render(
      <FlightMediaViewer
        media={mediaList[0]}
        mediaList={mediaList}
        onSelectMedia={id => selected.push(id)}
        onClose={closed}
      />
    );

    const modal = container.querySelector('.modal');
    expect(modal.classList.contains('flight-media-viewer-modal')).to.be.true;
    expect(container.querySelector('.flight-media-viewer-counter').textContent).to.equal('1 / 3');
    expect(container.querySelector('.flight-media-viewer-preview').getAttribute('src'))
      .to.equal('/api/media/1/file');
    expect(container.querySelector('.flight-media-viewer-info-button')).to.equal(null);
    expect(container.querySelector('.flight-media-viewer-details').textContent)
      .to.contain('48.10000, 11.20000');
    expect(container.querySelector('.flight-media-viewer-actions')).to.equal(null);
    expect(container.querySelector('.modal-close')).to.be.ok;
    expect(container.querySelector('.flight-media-viewer-toolbar')).to.equal(null);
    expect(container.querySelector('.modal-header .flight-media-viewer-counter')).to.be.ok;
    expect(container.querySelector('.modal-header .flight-media-viewer-fullscreen-button')).to.be.ok;
    const download = container.querySelector('.modal-header .flight-media-viewer-download-button');
    expect(download.getAttribute('href')).to.equal('/api/media/1/file?download=1');
    expect(download.getAttribute('download')).to.equal('file-1.jpg');

    fireEvent.click(container.querySelector('.flight-media-viewer-nav.x-next'));
    expect(selected).to.deep.equal([ 2 ]);

    fireEvent.click(container.querySelector('.flight-media-viewer-nav.x-prev'));
    expect(selected).to.deep.equal([2, 3]);

    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(selected).to.deep.equal([2, 3, 2]);

    rerender(
      <FlightMediaViewer
        media={mediaList[1]}
        mediaList={mediaList}
        onSelectMedia={id => selected.push(id)}
        onClose={closed}
      />
    );
    expect(container.querySelector('.flight-media-viewer-counter').textContent).to.equal('2 / 3');
    expect(container.querySelector('video.flight-media-viewer-preview')).to.be.ok;
  });

  it('hides navigation controls for a single media item', () => {
    const { container } = render(
      <FlightMediaViewer media={mediaList[0]} mediaList={[ mediaList[0] ]} onClose={() => {}}/>
    );
    expect(container.querySelector('.flight-media-viewer-counter')).to.equal(null);
    expect(container.querySelector('.flight-media-viewer-nav')).to.equal(null);
  });

  it('toggles fallback fullscreen while keeping navigation available', () => {
    const closed = Sinon.spy();
    const selected = [];
    const { container } = render(
      <FlightMediaViewer
        media={mediaList[0]}
        mediaList={mediaList}
        onSelectMedia={id => selected.push(id)}
        onClose={closed}
      />
    );

    const toggle = container.querySelector('.flight-media-viewer-fullscreen-button');
    expect(toggle.textContent).to.equal('Fullscreen');
    expect(container.querySelector('.flight-media-viewer-resize-handle')).to.be.ok;

    fireEvent.click(toggle);
    expect(container.querySelector('.flight-media-viewer-modal').classList.contains('x-fullscreen'))
      .to.be.true;
    expect(toggle.textContent).to.equal('Exit fullscreen');
    expect(container.querySelector('.flight-media-viewer-resize-handle')).to.equal(null);
    expect(container.querySelectorAll('.flight-media-viewer-nav')).to.have.length(2);
    expect(container.querySelector('.flight-media-viewer-details')).to.equal(null);
    const infoButton = container.querySelector('.flight-media-viewer-info-button');
    expect(infoButton).to.be.ok;
    expect(container.querySelector('.flight-media-viewer-info-wrap').classList.contains('x-open'))
      .to.be.false;
    expect(infoButton.getAttribute('aria-expanded')).to.equal('false');

    fireEvent.click(infoButton);
    expect(container.querySelector('.flight-media-viewer-info-wrap').classList.contains('x-open'))
      .to.be.true;
    expect(infoButton.getAttribute('aria-expanded')).to.equal('true');
    expect(container.querySelector('.flight-media-viewer-info-panel').textContent)
      .to.contain('48.10000, 11.20000');
    expect(container.querySelector('.flight-media-viewer-toolbar .flight-media-viewer-download-button'))
      .to.be.ok;

    fireEvent.click(container.querySelector('.flight-media-viewer-nav.x-next'));
    expect(selected).to.deep.equal([ 2 ]);
    expect(container.querySelector('.flight-media-viewer-info-wrap').classList.contains('x-open'))
      .to.be.true;

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closed).to.not.have.been.called;
    expect(container.querySelector('.flight-media-viewer-modal').classList.contains('x-fullscreen'))
      .to.be.false;
    expect(toggle.textContent).to.equal('Fullscreen');
    expect(container.querySelector('.flight-media-viewer-info-button')).to.equal(null);
    expect(container.querySelector('.flight-media-viewer-details')).to.be.ok;
  });

  it('keeps the fullscreen info panel pinned while navigating and closes on second click', () => {
    const { container, rerender } = render(
      <FlightMediaViewer media={mediaList[0]} mediaList={mediaList} onClose={() => {}}/>
    );
    fireEvent.click(container.querySelector('.flight-media-viewer-fullscreen-button'));
    fireEvent.click(container.querySelector('.flight-media-viewer-info-button'));
    expect(container.querySelector('.flight-media-viewer-info-panel').textContent)
      .to.contain('file-1.jpg');

    rerender(
      <FlightMediaViewer media={mediaList[1]} mediaList={mediaList} onClose={() => {}}/>
    );
    const wrap = container.querySelector('.flight-media-viewer-info-wrap');
    expect(wrap.classList.contains('x-open')).to.be.true;
    expect(container.querySelector('.flight-media-viewer-info-panel').textContent)
      .to.contain('file-2.mp4');
    expect(container.querySelector('.flight-media-viewer-info-panel').textContent)
      .not.to.contain('file-1.jpg');

    fireEvent.click(container.querySelector('.flight-media-viewer-info-button'));
    expect(container.querySelector('.flight-media-viewer-info-wrap').classList.contains('x-open'))
      .to.be.false;
  });

  it('resizes the viewer window by dragging the resize handle', () => {
    const rectStub = Sinon.stub(HTMLElement.prototype, 'getBoundingClientRect').returns({
      width: 800,
      height: 600,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600
    });
    const { container } = render(
      <FlightMediaViewer media={mediaList[0]} mediaList={mediaList} onClose={() => {}}/>
    );
    const modal = container.querySelector('.modal');
    const handle = container.querySelector('.flight-media-viewer-resize-handle');

    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 150, clientY: 140 }));
    expect(modal.style.width).to.equal('850px');
    expect(modal.style.height).to.equal('640px');
    expect(modal.classList.contains('x-custom-size')).to.be.true;
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 150, clientY: 140 }));

    rectStub.restore();
  });

  it('does not close when a resize drag ends outside the modal', () => {
    const closed = Sinon.spy();
    const { container } = render(
      <FlightMediaViewer media={mediaList[0]} mediaList={mediaList} onClose={closed}/>
    );
    const backdrop = container.querySelector('.modal-backdrop');
    const modal = container.querySelector('.modal');

    fireEvent.mouseDown(modal);
    fireEvent.click(backdrop);
    expect(closed).to.not.have.been.called;

    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(closed).to.have.been.calledOnce;
  });
});
