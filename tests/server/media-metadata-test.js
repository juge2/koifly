import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect } from 'chai';
import {
  extractPhotoMetadata,
  extractPhotoMetadataFromBuffer
} from '../../src/server/media/metadata';


describe('photo metadata extraction', () => {
  const fixture = path.join(__dirname, '../fixtures/media/gps-photo.jpg');
  const webpFixture = path.join(__dirname, '../fixtures/media/gps-photo.webp');
  const noExifWebpFixture = path.join(__dirname, '../fixtures/media/no-exif.webp');

  it('extracts GPS, capture time and orientation from a JPEG', async () => {
    const metadata = await extractPhotoMetadata(fixture);

    expect(metadata.gpsLat).to.be.closeTo(48.18333, 0.0001);
    expect(metadata.gpsLng).to.be.closeTo(11.5, 0.0001);
    expect(metadata.gpsAltitude).to.equal(750);
    expect(metadata.orientation).to.equal(1);
    expect(metadata.takenAt).to.be.instanceOf(Date);
    expect(metadata.takenAt.toISOString()).to.equal('2026-11-28T11:34:56.000Z');
  });

  it('extracts the same metadata from WebP EXIF chunks', async () => {
    const metadata = await extractPhotoMetadata(webpFixture);

    expect(metadata.gpsLat).to.be.closeTo(48.18333, 0.0001);
    expect(metadata.gpsLng).to.be.closeTo(11.5, 0.0001);
    expect(metadata.gpsAltitude).to.equal(750);
    expect(metadata.orientation).to.equal(1);
    expect(metadata.takenAt).to.be.instanceOf(Date);
    expect(metadata.takenAt.toISOString()).to.equal('2026-11-28T11:34:56.000Z');

    expect(await extractPhotoMetadata(noExifWebpFixture)).to.deep.equal({
      gpsLat: null,
      gpsLng: null,
      gpsAltitude: null,
      takenAt: null,
      orientation: null
    });
  });

  it('extracts metadata from in-memory JPEG and WebP buffers', async () => {
    const jpeg = await extractPhotoMetadataFromBuffer(fs.readFileSync(fixture));
    const webp = await extractPhotoMetadataFromBuffer(fs.readFileSync(webpFixture));

    for (const metadata of [jpeg, webp]) {
      expect(metadata.gpsLat).to.be.closeTo(48.18333, 0.0001);
      expect(metadata.gpsLng).to.be.closeTo(11.5, 0.0001);
      expect(metadata.gpsAltitude).to.equal(750);
      expect(metadata.orientation).to.equal(1);
      expect(metadata.takenAt.toISOString()).to.equal('2026-11-28T11:34:56.000Z');
    }

    const empty = {
      gpsLat: null,
      gpsLng: null,
      gpsAltitude: null,
      takenAt: null,
      orientation: null
    };
    expect(await extractPhotoMetadataFromBuffer(null)).to.deep.equal(empty);
    expect(await extractPhotoMetadataFromBuffer(Buffer.from('not an image')))
      .to.deep.equal(empty);
  });

  it('returns empty metadata for missing or non-image files', async () => {
    const empty = {
      gpsLat: null,
      gpsLng: null,
      gpsAltitude: null,
      takenAt: null,
      orientation: null
    };
    expect(await extractPhotoMetadata(null)).to.deep.equal(empty);
    expect(await extractPhotoMetadata('/tmp/does-not-exist-photo.jpg')).to.deep.equal(empty);

    const tempFile = path.join(os.tmpdir(), `koifly-not-image-${Date.now()}.bin`);
    fs.writeFileSync(tempFile, 'not an image');
    try {
      expect(await extractPhotoMetadata(tempFile)).to.deep.equal(empty);
    } finally {
      fs.unlinkSync(tempFile);
    }
  });
});
