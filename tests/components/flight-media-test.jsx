/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import FlightMediaModal from '../../src/components/flight-views/flight-media-modal';
import FlightMediaSection from '../../src/components/flight-views/flight-media';
import MediaAttachments from '../../src/components/flight-views/media-attachments';
import MediaUploader from '../../src/components/flight-views/media-uploader';
import LocationPickerMap from '../../src/components/common/maps/location-picker-map';
import MapFacade from '../../src/utils/map-facade';
import mediaService from '../../src/services/media-service';
import { formatByteSize } from '../../src/utils/media';


const media = [
  {
    id: 1,
    flightId: 5,
    type: 'photo',
    source: 'upload',
    title: 'GPS photo',
    caption: 'Landing',
    url: '/api/media/1/file',
    gpsLat: 48.1,
    gpsLng: 11.2,
    sizeBytes: 1024
  },
  {
    id: 2,
    flightId: 5,
    type: 'video',
    source: 'external',
    title: 'Cloud video',
    url: 'https://example.com/video',
    externalUrl: 'https://example.com/video'
  }
];


describe('FlightMediaSection component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  const selectFiles = (container, files) => {
    const input = container.querySelector('.media-upload-input');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: files
    });
    fireEvent.change(input);
  };

  it('renders media cards with download links and linked note chips', () => {
    const opened = [];
    const notes = {
      version: 1,
      sections: [ { id: 'n1', pointIndex: null, title: 'Overview', text: 'Note', attachments: [ '1' ] } ]
    };
    const { container, getByText } = render(
      <FlightMediaSection
        flightId={5}
        canEdit={true}
        media={media}
        quota={{ usedBytes: 1024, quotaBytes: 2048, remainingBytes: 1024 }}
        notes={notes}
        onOpenMedia={id => opened.push(id)}
      />
    );

    expect(getByText('Media')).to.be.ok;
    expect(container.querySelectorAll('.flight-media-card')).to.have.length(2);
    expect(container.querySelector('.flight-media-card-image').getAttribute('src')).to.equal('/api/media/1/file');
    expect(container.querySelector('.flight-media-badge.x-gps')).to.be.ok;
    expect(container.querySelector('.flight-media-badge.x-source').textContent).to.equal('External');
    expect(container.querySelector('[data-testid=media-quota]')).to.equal(null);
    const download = container.querySelector('.flight-media-card-download');
    expect(download.getAttribute('href')).to.equal('/api/media/1/file?download=1');
    expect(download.textContent).to.equal('Download');
    expect(container.querySelector('.flight-media-linked-note').textContent).to.contain('Note 1');
    expect(container.querySelector('.flight-media .media-upload-input')).to.be.ok;
    expect(container.querySelector('.flight-media-add-link')).to.be.ok;

    fireEvent.click(container.querySelector('.flight-media-card-preview'));
    expect(opened).to.deep.equal([ 1 ]);
  });

  it('shows quota on a flight only while media is uploading or uploaded', async () => {
    let resolveUpload;
    const uploadStub = Sinon.stub(mediaService, 'uploadFile').returns(new Promise(resolve => {
      resolveUpload = resolve;
    }));
    const { container } = render(
      <FlightMediaSection
        flightId={5}
        canEdit={true}
        media={media}
        quota={{ usedBytes: 1024, quotaBytes: 2048, remainingBytes: 1024 }}
      />
    );

    expect(container.querySelector('[data-testid=media-quota]')).to.equal(null);

    selectFiles(container, [ { name: 'new-photo.jpg', size: 1024, type: 'image/jpeg' } ]);
    expect(uploadStub.calledOnce).to.be.true;
    expect(container.querySelector('[data-testid=media-quota]').textContent)
      .to.contain(formatByteSize(1024));

    resolveUpload({
      media: { id: 9, title: 'new-photo.jpg', type: 'photo' },
      quota: { usedBytes: 2048, quotaBytes: 2048, remainingBytes: 0 }
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(container.querySelector('[data-testid=media-quota]').textContent)
      .to.contain(formatByteSize(2048));

    fireEvent.click(container.querySelector('.media-upload-item-action'));
    expect(container.querySelector('[data-testid=media-quota]')).to.equal(null);
  });

  it('ignores an upload that completes after switching to another flight', async () => {
    let resolveUpload;
    const uploadStub = Sinon.stub(mediaService, 'uploadFile').returns(new Promise(resolve => {
      resolveUpload = resolve;
    }));
    const added = [];
    const handleMediaAdded = (item, quota, uploadFlightId) => {
      added.push([item.id, quota.usedBytes, uploadFlightId]);
    };
    const { container, rerender } = render(
      <FlightMediaSection
        flightId={5}
        canEdit={true}
        media={media}
        onMediaAdded={handleMediaAdded}
      />
    );

    selectFiles(container, [ { name: 'new-photo.jpg', size: 1024, type: 'image/jpeg' } ]);
    expect(uploadStub.calledOnce).to.be.true;
    expect(uploadStub.firstCall.args[0]).to.equal(5);

    rerender(
      <FlightMediaSection
        flightId={7}
        canEdit={true}
        media={media}
        onMediaAdded={handleMediaAdded}
      />
    );
    resolveUpload({
      media: { id: 9, title: 'new-photo.jpg', type: 'photo' },
      quota: { usedBytes: 2048 }
    });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(added).to.deep.equal([]);
  });

  it('hides editing actions and upload controls for read-only flights', () => {
    const { container } = render(
      <FlightMediaSection flightId={5} canEdit={false} media={media}/>
    );

    expect(container.querySelector('.flight-media .media-upload-input')).to.equal(null);
    expect(container.querySelector('.flight-media-add-link')).to.equal(null);
    expect(container.querySelector('.flight-media-card-action')).to.equal(null);
    expect(container.querySelectorAll('.flight-media-card')).to.have.length(2);
    expect(container.querySelector('.flight-media-card-download')).to.be.ok;
  });
});


describe('MediaAttachments component', () => {
  afterEach(cleanup);

  it('renders media thumbnails/chips and calls callbacks', () => {
    const opened = [];
    const removed = [];
    const { container } = render(
      <MediaAttachments
        attachments={['1', '2', { title: 'Legacy link', url: 'https://example.com/x' }]}
        media={media}
        onOpenMedia={id => opened.push(id)}
        onRemove={index => removed.push(index)}
        canRemove={true}
      />
    );

    const chips = container.querySelectorAll('.media-attachment');
    expect(chips).to.have.length(3);
    expect(chips[0].querySelector('.media-attachment-thumb')).to.be.ok;
    expect(chips[0].textContent).to.contain('GPS photo');
    expect(chips[1].textContent).to.contain('Cloud video');
    expect(chips[2].querySelector('a').getAttribute('target')).to.equal('_blank');

    fireEvent.click(chips[0].querySelector('.media-attachment-open'));
    expect(opened).to.deep.equal([ 1 ]);

    fireEvent.click(chips[1].querySelector('.media-attachment-remove'));
    expect(removed).to.deep.equal([ 1 ]);
  });
});


describe('MediaUploader component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  const selectFiles = (container, files) => {
    const input = container.querySelector('.media-upload-input');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: files
    });
    fireEvent.change(input);
  };

  it('uploads multiple selected files sequentially and reports each result', async () => {
    const uploaded = [];
    const uploadStub = Sinon.stub(mediaService, 'uploadFile').callsFake((flightId, file) => Promise.resolve({
      media: { id: file.name === 'a.jpg' ? 1 : 2, title: file.name, type: 'photo' },
      quota: { usedBytes: 10 }
    }));
    const { container } = render(
      <MediaUploader
        flightId={5}
        onUploaded={(item, quota) => uploaded.push([item.id, quota.usedBytes])}
      />
    );

    selectFiles(container, [
      { name: 'a.jpg', size: 10, type: 'image/jpeg' },
      { name: 'b.jpg', size: 20, type: 'image/jpeg' }
    ]);

    await new Promise(resolve => setTimeout(resolve, 30));
    expect(uploadStub.callCount).to.equal(2);
    expect(uploadStub.firstCall.args[1].name).to.equal('a.jpg');
    expect(uploadStub.secondCall.args[1].name).to.equal('b.jpg');
    expect(uploaded).to.deep.equal([[1, 10], [2, 10]]);
  });

  it('shows an upload error and retries manually', async () => {
    const uploadStub = Sinon.stub(mediaService, 'uploadFile');
    uploadStub.onFirstCall().rejects(new Error('Quota exceeded'));
    uploadStub.onSecondCall().resolves({
      media: { id: 9, title: 'photo.jpg' },
      quota: { usedBytes: 15 }
    });
    const uploaded = [];
    const { container, getByText } = render(
      <MediaUploader flightId={5} onUploaded={item => uploaded.push(item.id)}/>
    );

    selectFiles(container, [ { name: 'photo.jpg', size: 15, type: 'image/jpeg' } ]);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(container.textContent).to.contain('Quota exceeded');

    fireEvent.click(getByText('Retry'));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(uploadStub.callCount).to.equal(2);
    expect(uploaded).to.deep.equal([ 9 ]);
  });

  it('uses the flight id captured when each file was queued', async () => {
    const resolvers = [];
    const uploadStub = Sinon.stub(mediaService, 'uploadFile').callsFake((flightId, file) => (
      new Promise(resolve => {
        resolvers.push(() => resolve({
          media: { id: file.name, title: file.name },
          quota: { usedBytes: 10 }
        }));
      })
    ));
    const uploaded = [];
    const onUploaded = (item, quota, uploadFlightId) => {
      uploaded.push([item.id, uploadFlightId]);
    };
    const { container, rerender } = render(
      <MediaUploader flightId={5} onUploaded={onUploaded}/>
    );

    selectFiles(container, [ { name: 'a.jpg', size: 10, type: 'image/jpeg' } ]);
    expect(uploadStub.callCount).to.equal(1);
    expect(uploadStub.firstCall.args[0]).to.equal(5);

    rerender(<MediaUploader flightId={7} onUploaded={onUploaded}/>);
    selectFiles(container, [ { name: 'b.jpg', size: 20, type: 'image/jpeg' } ]);
    expect(uploadStub.callCount).to.equal(1);

    resolvers[0]();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(uploadStub.callCount).to.equal(2);
    expect(uploadStub.secondCall.args[0]).to.equal(7);

    resolvers[1]();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(uploaded).to.deep.equal([['a.jpg', 5], ['b.jpg', 7]]);
  });
});


describe('LocationPickerMap component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  const createFakeFacade = () => ({
    createMap: Sinon.spy(),
    createLocationPicker: Sinon.spy(),
    movePickerMarker: Sinon.spy(),
    recenterMap: Sinon.spy(),
    destroyMap: Sinon.spy()
  });

  const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

  it('centers on the existing GPS point or flight start and enables map picking', async () => {
    const facade = createFakeFacade();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const changes = [];
    const { container, rerender, unmount } = render(
      <LocationPickerMap
        lat={null}
        lng={null}
        markerId={7}
        startCenter={{ lat: 48.1, lng: 11.2 }}
        onChange={coords => changes.push(coords)}
      />
    );

    await flushPromises();
    expect(facade.createMap.firstCall.args[1]).to.deep.equal({ lat: 48.1, lng: 11.2 });
    expect(facade.createMap.firstCall.args[2]).to.equal(13);
    expect(facade.createLocationPicker.calledOnce).to.be.true;
    expect(facade.createLocationPicker.firstCall.args[0]).to.equal(7);
    expect(facade.createLocationPicker.firstCall.args[1]).to.equal(null);

    // Simulated map click coordinates rounded to 6 decimals.
    facade.createLocationPicker.firstCall.args[2]({ lat: 48.123456789, lng: 11.987654321 });
    expect(changes).to.deep.equal([ { lat: 48.123457, lng: 11.987654 } ]);

    rerender(
      <LocationPickerMap
        lat='48.5'
        lng='11.5'
        markerId={7}
        startCenter={{ lat: 48.1, lng: 11.2 }}
        onChange={coords => changes.push(coords)}
      />
    );
    expect(facade.movePickerMarker.lastCall.args[0]).to.deep.equal({ lat: 48.5, lng: 11.5 });

    rerender(
      <LocationPickerMap
        lat='47.56'
        lng='10.7742'
        markerId={7}
        startCenter={{ lat: 48.1, lng: 11.2 }}
        onChange={coords => changes.push(coords)}
      />
    );
    expect(facade.movePickerMarker.lastCall.args[0]).to.deep.equal({ lat: 47.56, lng: 10.7742 });
    expect(facade.recenterMap.firstCall.args).to.deep.equal([
      { lat: 47.56, lng: 10.7742 },
      13
    ]);

    fireEvent.click(container.querySelector('.location-picker-center-start'));
    expect(facade.recenterMap.lastCall.args).to.deep.equal([
      { lat: 48.1, lng: 11.2 },
      13
    ]);

    unmount();
    expect(facade.destroyMap.calledOnce).to.be.true;
  });

  it('centers on current GPS and uses the default center when no locations are known', async () => {
    const facade = createFakeFacade();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const { unmount } = render(
      <LocationPickerMap lat={47.5} lng={8.5} startCenter={{ lat: 48.1, lng: 11.2 }}/>
    );
    await flushPromises();
    expect(facade.createMap.firstCall.args[1]).to.deep.equal({ lat: 47.5, lng: 8.5 });
    expect(facade.createLocationPicker.firstCall.args[1]).to.deep.equal({ lat: 47.5, lng: 8.5 });
    unmount();

    const facade2 = createFakeFacade();
    MapFacade.createPromise.restore();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade2);
    const second = render(<LocationPickerMap/>);
    await flushPromises();
    expect(facade2.createMap.firstCall.args[2]).to.equal(6);
    second.unmount();
  });
});


describe('FlightMediaModal date/time proposal', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('proposes flight date/time for a photo without EXIF capture time', async () => {
    const facade = {
      createMap: Sinon.spy(),
      createLocationPicker: Sinon.spy(),
      movePickerMarker: Sinon.spy(),
      recenterMap: Sinon.spy(),
      destroyMap: Sinon.spy()
    };
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const { container } = render(
      <FlightMediaModal
        mode='edit'
        media={{
          id: 1,
          type: 'photo',
          source: 'upload',
          title: 'No EXIF photo',
          takenAt: null
        }}
        flightDate='2026-11-28'
        flightTime='11:53'
        startCoords={{ lat: 48.1, lng: 11.2 }}
        onClose={() => {}}
        onSave={() => Promise.resolve()}
      />
    );
    await new Promise(resolve => setTimeout(resolve, 0));

    const input = container.querySelector('#flight-media-taken-at');
    expect(input.value).to.equal('2026-11-28T11:53');
    expect(container.querySelector('.flight-media-modal-suggestion').textContent)
      .to.contain('flight date/time');
    expect(container.querySelector('.location-picker-map')).to.be.ok;
  });

  it('keeps an existing EXIF date/time and does not show the suggestion', async () => {
    const facade = {
      createMap: Sinon.spy(),
      createLocationPicker: Sinon.spy(),
      movePickerMarker: Sinon.spy(),
      recenterMap: Sinon.spy(),
      destroyMap: Sinon.spy()
    };
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const existingDate = new Date(2026, 0, 2, 9, 30);
    const { container } = render(
      <FlightMediaModal
        mode='edit'
        media={{
          id: 2,
          type: 'photo',
          source: 'upload',
          title: 'EXIF photo',
          takenAt: existingDate.toISOString(),
          gpsLat: 48.18,
          gpsLng: 11.5
        }}
        flightDate='2026-11-28'
        flightTime='11:53'
        onClose={() => {}}
        onSave={() => Promise.resolve()}
      />
    );
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(container.querySelector('#flight-media-taken-at').value)
      .to.equal('2026-01-02T09:30');
    expect(container.querySelector('.flight-media-modal-suggestion')).to.equal(null);
    expect(facade.createMap.firstCall.args[1]).to.deep.equal({ lat: 48.18, lng: 11.5 });
  });

  it('automatically extracts capture time and GPS from an external photo link', async () => {
    const facade = {
      createMap: Sinon.spy(),
      createLocationPicker: Sinon.spy(),
      movePickerMarker: Sinon.spy(),
      recenterMap: Sinon.spy(),
      destroyMap: Sinon.spy()
    };
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const extractStub = Sinon.stub(mediaService, 'extractExternalMetadata').resolves({
      metadata: {
        takenAt: '2024-07-31T12:57:26.000Z',
        gpsLat: 47.56,
        gpsLng: 10.7742,
        gpsAltitude: 2043,
        orientation: 6
      }
    });
    const { container } = render(
      <FlightMediaModal
        mode='external'
        onClose={() => {}}
        onSave={() => Promise.resolve()}
      />
    );
    await new Promise(resolve => setTimeout(resolve, 0));

    fireEvent.change(container.querySelector('#flight-media-external-url'), {
      target: { value: 'https://cloud.example.com/s/abc123/preview' }
    });
    expect(extractStub.called).to.equal(false);

    await new Promise(resolve => setTimeout(resolve, 650));

    expect(extractStub.calledOnceWith('https://cloud.example.com/s/abc123/preview')).to.be.true;
    const expectedDate = new Date('2024-07-31T12:57:26.000Z');
    const pad = number => String(number).padStart(2, '0');
    expect(container.querySelector('#flight-media-taken-at').value).to.equal(
      `${expectedDate.getFullYear()}-${pad(expectedDate.getMonth() + 1)}-` +
      `${pad(expectedDate.getDate())}T${pad(expectedDate.getHours())}:` +
      `${pad(expectedDate.getMinutes())}`
    );
    expect(container.querySelector('#flight-media-lat').value).to.equal('47.56');
    expect(container.querySelector('#flight-media-lng').value).to.equal('10.7742');
    expect(container.querySelector('#flight-media-alt').value).to.equal('2043');
    expect(container.querySelector('.flight-media-modal-extract-message').textContent)
      .to.contain('EXIF extracted');
    expect(facade.movePickerMarker.lastCall.args[0]).to.deep.equal({
      lat: 47.56,
      lng: 10.7742
    });
    expect(facade.recenterMap.lastCall.args[0]).to.deep.equal({
      lat: 47.56,
      lng: 10.7742
    });
  });

  it('reports when the external link has no EXIF or metadata is unavailable', async () => {
    const facade = {
      createMap: Sinon.spy(),
      createLocationPicker: Sinon.spy(),
      movePickerMarker: Sinon.spy(),
      recenterMap: Sinon.spy(),
      destroyMap: Sinon.spy()
    };
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const extractStub = Sinon.stub(mediaService, 'extractExternalMetadata').resolves({
      metadata: {
        takenAt: null,
        gpsLat: null,
        gpsLng: null,
        gpsAltitude: null,
        orientation: null
      }
    });
    const { container } = render(
      <FlightMediaModal
        mode='external'
        onClose={() => {}}
        onSave={() => Promise.resolve()}
      />
    );
    await new Promise(resolve => setTimeout(resolve, 0));

    fireEvent.change(container.querySelector('#flight-media-external-url'), {
      target: { value: 'https://cloud.example.com/s/abc123/preview' }
    });
    await new Promise(resolve => setTimeout(resolve, 650));

    expect(container.querySelector('.flight-media-modal-extract-message').textContent)
      .to.contain('No EXIF metadata');

    extractStub.rejects(new Error('Could not read EXIF metadata'));
    fireEvent.change(container.querySelector('#flight-media-external-url'), {
      target: { value: 'https://example.com/page' }
    });
    await new Promise(resolve => setTimeout(resolve, 650));

    expect(container.querySelector('.flight-media-modal-extract-message').textContent)
      .to.contain('not available');
  });

  it('shows an instant preview for external photo links and falls back on error', async () => {
    const facade = {
      createMap: Sinon.spy(),
      createLocationPicker: Sinon.spy(),
      movePickerMarker: Sinon.spy(),
      recenterMap: Sinon.spy(),
      destroyMap: Sinon.spy()
    };
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    Sinon.stub(mediaService, 'extractExternalMetadata').resolves({
      metadata: {
        takenAt: null,
        gpsLat: null,
        gpsLng: null,
        gpsAltitude: null,
        orientation: null
      }
    });
    const { container } = render(
      <FlightMediaModal
        mode='external'
        onClose={() => {}}
        onSave={() => Promise.resolve()}
      />
    );
    await new Promise(resolve => setTimeout(resolve, 0));

    const url = 'https://cloud.example.com/s/abc123/preview';
    fireEvent.change(container.querySelector('#flight-media-external-url'), {
      target: { value: url }
    });
    const image = container.querySelector('.flight-media-modal-preview-image');
    expect(image).to.be.ok;
    expect(image.getAttribute('src')).to.equal(url);

    fireEvent.error(image);
    expect(container.querySelector('.flight-media-modal-preview-image')).to.equal(null);
    expect(container.querySelector('.flight-media-modal-preview-fallback').textContent)
      .to.contain('Preview not available');

    fireEvent.change(container.querySelector('#flight-media-external-url'), {
      target: { value: 'https://cloud.example.com/s/newtoken/preview' }
    });
    expect(container.querySelector('.flight-media-modal-preview-image').getAttribute('src'))
      .to.equal('https://cloud.example.com/s/newtoken/preview');

    fireEvent.change(container.querySelector('#flight-media-type'), {
      target: { value: 'video' }
    });
    expect(container.querySelector('.flight-media-modal-preview')).to.equal(null);
    expect(container.querySelector('.flight-media-modal-extract-message')).to.equal(null);
  });

  it('updates coordinates when a map point is picked', async () => {
    const facade = {
      createMap: Sinon.spy(),
      createLocationPicker: Sinon.spy(),
      movePickerMarker: Sinon.spy(),
      recenterMap: Sinon.spy(),
      destroyMap: Sinon.spy()
    };
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const { container } = render(
      <FlightMediaModal
        mode='edit'
        media={{
          id: 3,
          type: 'video',
          source: 'upload',
          title: 'No GPS video',
          takenAt: null
        }}
        flightDate='2026-11-28'
        flightTime='11:53'
        startCoords={{ lat: 48.1, lng: 11.2 }}
        onClose={() => {}}
        onSave={() => Promise.resolve()}
      />
    );
    await new Promise(resolve => setTimeout(resolve, 0));

    const pickerCallback = facade.createLocationPicker.firstCall.args[2];
    pickerCallback({ lat: 47.1234567, lng: 9.7654321 });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(container.querySelector('#flight-media-lat').value).to.equal('47.123457');
    expect(container.querySelector('#flight-media-lng').value).to.equal('9.765432');
  });
});
