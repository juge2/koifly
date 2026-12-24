import { expect } from 'chai';
import {
  buildFlightDateTimeLocal,
  formatByteSize,
  formatMediaForClient,
  getExtensionForMimeType,
  getExternalDownloadUrl,
  getMediaDownloadName,
  getMediaDownloadUrl,
  getMediaListSummary,
  getMediaMarkerPoints,
  getMimeTypeForFile,
  inferMediaType,
  isDirectMediaUrl,
  normalizeExternalMediaUrl,
  normalizeMediaGps,
  parseByteRange,
  parseByteSize
} from '../../src/utils/media';


describe('media helpers', () => {
  it('parses human-readable byte sizes', () => {
    expect(parseByteSize('500MB')).to.equal(500 * 1024 * 1024);
    expect(parseByteSize('2 GB')).to.equal(2 * 1024 * 1024 * 1024);
    expect(parseByteSize('1.5kb')).to.equal(1536);
    expect(parseByteSize('1024')).to.equal(1024);
    expect(parseByteSize(42)).to.equal(42);
    expect(() => parseByteSize('2XB')).to.throw(/unit/);
    expect(() => parseByteSize('size')).to.throw(/Invalid/);
    expect(() => parseByteSize(-1)).to.throw(/Invalid/);
  });

  it('builds list summary fields from media records', () => {
    expect(getMediaListSummary(null)).to.deep.equal({
      mediaCount: 0,
      mediaSize: 0,
      mediaCaptions: '',
      mediaCaptionsList: []
    });

    const summary = getMediaListSummary([
      { id: 1, caption: ' Landing ', sizeBytes: 1024 },
      { id: 2, caption: '', sizeBytes: '2048' },
      { id: 3, caption: 'Deleted', sizeBytes: 4096, see: false },
      { id: 4, caption: null, sizeBytes: 'not-a-number' },
      null
    ]);

    expect(summary).to.deep.equal({
      mediaCount: 3,
      mediaSize: 3072,
      mediaCaptions: 'Landing',
      mediaCaptionsList: [ 'Landing' ]
    });
  });

  it('formats byte sizes with binary units', () => {
    expect(formatByteSize(0)).to.equal('0 B');
    expect(formatByteSize(1024)).to.equal('1 KB');
    expect(formatByteSize(1536)).to.equal('1.5 KB');
    expect(formatByteSize(2 * 1024 * 1024 * 1024)).to.equal('2 GB');
    expect(formatByteSize(null)).to.equal('0 B');
  });

  it('builds flight date/time values for datetime-local inputs', () => {
    expect(buildFlightDateTimeLocal('2026-11-28', '11:53')).to.equal('2026-11-28T11:53');
    expect(buildFlightDateTimeLocal('2026-11-28', '11:53:20')).to.equal('2026-11-28T11:53');
    expect(buildFlightDateTimeLocal('2026-11-28', null)).to.equal('2026-11-28T00:00');
    expect(buildFlightDateTimeLocal('', '11:53')).to.equal('');
    expect(buildFlightDateTimeLocal(null, null)).to.equal('');
  });

  it('maps MIME types and file extensions', () => {
    expect(inferMediaType('image/jpeg')).to.equal('photo');
    expect(inferMediaType('video/mp4')).to.equal('video');
    expect(inferMediaType('application/pdf')).to.equal('file');
    expect(getExtensionForMimeType('image/png')).to.equal('png');
    expect(getExtensionForMimeType('video/quicktime')).to.equal('mov');
    expect(getExtensionForMimeType('application/octet-stream')).to.equal('bin');
    expect(getMimeTypeForFile({ name: 'photo.JPG', type: '' })).to.equal('image/jpeg');
    expect(getMimeTypeForFile({ name: 'clip.webm', type: 'video/webm; codecs=vp9' })).to.equal('video/webm');
  });

  it('builds download links for uploads and external cloud links', () => {
    expect(getExternalDownloadUrl('https://cloud.example.com/s/abc123/preview'))
      .to.equal('https://cloud.example.com/s/abc123/download');
    expect(getExternalDownloadUrl('https://cloud.example.com/s/abc123/download?x=1'))
      .to.equal('https://cloud.example.com/s/abc123/download?x=1');
    expect(getExternalDownloadUrl('https://example.com/photo.jpg'))
      .to.equal('https://example.com/photo.jpg');

    const upload = {
      source: 'upload',
      url: '/api/media/7/file',
      fileName: 'photo.jpg'
    };
    expect(getMediaDownloadUrl(upload)).to.equal('/api/media/7/file?download=1');
    expect(getMediaDownloadName(upload)).to.equal('photo.jpg');

    const external = {
      source: 'external',
      url: 'https://cloud.example.com/s/abc123/preview',
      externalUrl: 'https://cloud.example.com/s/abc123/preview',
      title: 'Shared photo'
    };
    expect(getMediaDownloadUrl(external)).to.equal('https://cloud.example.com/s/abc123/download');
    expect(getMediaDownloadName(external)).to.equal('Shared photo');
  });

  it('accepts only safe http(s) external links', () => {
    expect(normalizeExternalMediaUrl('https://example.com/photo.jpg')).to.equal('https://example.com/photo.jpg');
    expect(normalizeExternalMediaUrl('http://example.com/video?id=1')).to.equal('http://example.com/video?id=1');
    expect(normalizeExternalMediaUrl(['java', 'script:alert(1)'].join(''))).to.equal(null);
    expect(normalizeExternalMediaUrl('data:text/html,hello')).to.equal(null);
    expect(normalizeExternalMediaUrl('ftp://example.com/file')).to.equal(null);
    expect(normalizeExternalMediaUrl('https://user:pass@example.com/file')).to.equal(null);
    expect(normalizeExternalMediaUrl('   ')).to.equal(null);
    expect(normalizeExternalMediaUrl(null)).to.equal(null);
  });

  it('normalizes optional GPS coordinates', () => {
    expect(normalizeMediaGps({})).to.deep.equal({
      gpsLat: null,
      gpsLng: null,
      gpsAltitude: null
    });
    expect(normalizeMediaGps({
      gpsLat: '48.18',
      gpsLng: '11.5',
      gpsAltitude: '750'
    })).to.deep.equal({
      gpsLat: 48.18,
      gpsLng: 11.5,
      gpsAltitude: 750
    });
    expect(normalizeMediaGps({ gpsLat: 48 }).error).to.contain('together');
    expect(normalizeMediaGps({ gpsLat: 91, gpsLng: 11 }).error).to.contain('Latitude');
    expect(normalizeMediaGps({ gpsLat: 48, gpsLng: 181 }).error).to.contain('Longitude');
    expect(normalizeMediaGps({ gpsLat: 'x', gpsLng: 11 }).error).to.contain('numbers');
  });

  it('formats media records for clients and builds map markers', () => {
    const upload = formatMediaForClient({
      id: 7,
      pilotId: 2,
      flightId: 3,
      type: 'photo',
      source: 'upload',
      title: 'Photo',
      sizeBytes: '1234',
      storageId: 'main',
      storageKey: 'secret-path.jpg',
      gpsLat: '48.1',
      gpsLng: '11.2',
      see: true
    });
    expect(upload.url).to.equal('/api/media/7/file');
    expect(upload.sizeBytes).to.equal(1234);
    expect(upload.gpsLat).to.equal(48.1);
    expect(upload).to.not.have.property('storageKey');
    expect(upload).to.not.have.property('storageId');

    const external = formatMediaForClient({
      id: 8,
      source: 'external',
      externalUrl: 'https://example.com/a.jpg',
      see: false
    });
    expect(external.url).to.equal('https://example.com/a.jpg');
    expect(external.see).to.equal(false);

    expect(getMediaMarkerPoints([
      { id: 1, gpsLat: 48.1, gpsLng: 11.2, type: 'photo', title: 'A' },
      { id: 2, gpsLat: null, gpsLng: null },
      { id: 3, gpsLat: 47, gpsLng: 8, type: 'video' }
    ])).to.deep.equal([
      { id: 1, lat: 48.1, lng: 11.2, type: 'photo', title: 'A' },
      { id: 3, lat: 47, lng: 8, type: 'video', title: 'Media' }
    ]);
  });

  it('detects direct external media URLs by type', () => {
    expect(isDirectMediaUrl('https://example.com/photo.JPG?raw=1', 'photo')).to.equal(true);
    expect(isDirectMediaUrl('https://example.com/photo.webp#x', 'photo')).to.equal(true);
    expect(isDirectMediaUrl('https://drive.google.com/file/d/123/view', 'photo')).to.equal(false);
    expect(isDirectMediaUrl('https://example.com/clip.mp4', 'video')).to.equal(true);
    expect(isDirectMediaUrl('https://example.com/clip.mp4', 'photo')).to.equal(false);
    expect(isDirectMediaUrl('https://cloud.example.com/s/abc123/preview', 'photo')).to.equal(true);
    expect(isDirectMediaUrl('https://cloud.example.com/index.php/s/abc123/preview', 'photo'))
      .to.equal(true);
    expect(isDirectMediaUrl('https://cloud.example.com/s/abc123/preview?fileId=7', 'photo'))
      .to.equal(true);
    expect(isDirectMediaUrl('https://cloud.example.com/s/abc123/download', 'photo')).to.equal(true);
    expect(isDirectMediaUrl('https://cloud.example.com/s/abc123/download', 'video')).to.equal(true);
    expect(isDirectMediaUrl('https://cloud.example.com/s/abc123/preview', 'video')).to.equal(false);
    expect(isDirectMediaUrl('https://cloud.example.com/s/abc123', 'photo')).to.equal(false);
  });

  it('parses single byte range requests', () => {
    expect(parseByteRange(undefined, 100)).to.equal(null);
    expect(parseByteRange('bytes=0-9', 100)).to.deep.equal({ start: 0, end: 9 });
    expect(parseByteRange('bytes=90-', 100)).to.deep.equal({ start: 90, end: 99 });
    expect(parseByteRange('bytes=-10', 100)).to.deep.equal({ start: 90, end: 99 });
    expect(parseByteRange('bytes=50-500', 100)).to.deep.equal({ start: 50, end: 99 });
    expect(parseByteRange('bytes=100-120', 100)).to.deep.equal({ invalid: true });
    expect(parseByteRange('bytes=0-1,4-5', 100)).to.deep.equal({ invalid: true });
    expect(parseByteRange('items=0-9', 100)).to.deep.equal({ invalid: true });
  });
});
