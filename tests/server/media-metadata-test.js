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
  // EXIF DateTimeOriginal has no timezone and is interpreted in local time.
  const expectedTakenAt = new Date(2026, 10, 28, 12, 34, 56).toISOString();

  it('extracts GPS, capture time and orientation from a JPEG', async () => {
    const metadata = await extractPhotoMetadata(fixture);

    expect(metadata.gpsLat).to.be.closeTo(48.18333, 0.0001);
    expect(metadata.gpsLng).to.be.closeTo(11.5, 0.0001);
    expect(metadata.gpsAltitude).to.equal(750);
    expect(metadata.orientation).to.equal(1);
    expect(metadata.takenAt).to.be.instanceOf(Date);
    expect(metadata.takenAt.toISOString()).to.equal(expectedTakenAt);
  });

  it('extracts the same metadata from WebP EXIF chunks', async () => {
    const metadata = await extractPhotoMetadata(webpFixture);

    expect(metadata.gpsLat).to.be.closeTo(48.18333, 0.0001);
    expect(metadata.gpsLng).to.be.closeTo(11.5, 0.0001);
    expect(metadata.gpsAltitude).to.equal(750);
    expect(metadata.orientation).to.equal(1);
    expect(metadata.takenAt).to.be.instanceOf(Date);
    expect(metadata.takenAt.toISOString()).to.equal(expectedTakenAt);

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
      expect(metadata.takenAt.toISOString()).to.equal(expectedTakenAt);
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

  it('rejects crafted WebP files with zero-size or oversized chunks without hanging', async () => {
    const empty = {
      gpsLat: null,
      gpsLng: null,
      gpsAltitude: null,
      takenAt: null,
      orientation: null
    };
    const makeChunk = (id, data) => {
      const header = Buffer.alloc(8);
      header.write(id, 0, 4, 'latin1');
      header.writeUInt32LE(data.length, 4);
      return Buffer.concat([header, data, Buffer.alloc(data.length % 2)]);
    };
    const makeWebp = chunks => {
      const body = Buffer.concat(chunks.map(chunk => makeChunk(chunk.id, chunk.data)));
      const header = Buffer.alloc(12);
      header.write('RIFF', 0, 4, 'latin1');
      header.writeUInt32LE(4 + body.length, 4);
      header.write('WEBP', 8, 4, 'latin1');
      return Buffer.concat([header, body]);
    };

    const zeroSizeChunk = makeWebp([
      { id: 'VP8X', data: Buffer.alloc(0) },
      { id: 'EXIF', data: Buffer.from('Exif\0\0') }
    ]);
    const oversizedHeader = Buffer.alloc(20);
    oversizedHeader.write('RIFF', 0, 4, 'latin1');
    oversizedHeader.writeUInt32LE(12, 4);
    oversizedHeader.write('WEBP', 8, 4, 'latin1');
    oversizedHeader.write('VP8X', 12, 4, 'latin1');
    oversizedHeader.writeUInt32LE(0xFFFFFFFF, 16);

    expect(await extractPhotoMetadataFromBuffer(zeroSizeChunk)).to.deep.equal(empty);
    expect(await extractPhotoMetadataFromBuffer(oversizedHeader)).to.deep.equal(empty);

    const tempFiles = [];
    try {
      [zeroSizeChunk, oversizedHeader].forEach((buffer, index) => {
        const tempFile = path.join(os.tmpdir(), `koifly-crafted-webp-${Date.now()}-${index}.webp`);
        fs.writeFileSync(tempFile, buffer);
        tempFiles.push(tempFile);
      });
      expect(await extractPhotoMetadata(tempFiles[0])).to.deep.equal(empty);
      expect(await extractPhotoMetadata(tempFiles[1])).to.deep.equal(empty);
    } finally {
      tempFiles.forEach(file => {
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      });
    }
  });

  it('stops scanning WebP after the maximum number of chunks', async () => {
    const empty = {
      gpsLat: null,
      gpsLng: null,
      gpsAltitude: null,
      takenAt: null,
      orientation: null
    };
    const fixtureBuffer = fs.readFileSync(webpFixture);
    let exifChunk = null;
    let offset = 12;
    while (offset + 8 <= fixtureBuffer.length) {
      const chunkId = fixtureBuffer.toString('latin1', offset, offset + 4);
      const chunkSize = fixtureBuffer.readUInt32LE(offset + 4);
      if (chunkId === 'EXIF') {
        exifChunk = fixtureBuffer.slice(offset + 8, offset + 8 + chunkSize);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }

    const makeChunk = (id, data) => {
      const header = Buffer.alloc(8);
      header.write(id, 0, 4, 'latin1');
      header.writeUInt32LE(data.length, 4);
      return Buffer.concat([header, data, Buffer.alloc(data.length % 2)]);
    };
    const paddingChunk = makeChunk('VP8 ', Buffer.from([1, 2]));
    const chunks = [];
    for (let index = 0; index < 65; index++) {
      chunks.push(paddingChunk);
    }
    chunks.push(makeChunk('EXIF', exifChunk));
    const body = Buffer.concat(chunks);
    const header = Buffer.alloc(12);
    header.write('RIFF', 0, 4, 'latin1');
    header.writeUInt32LE(4 + body.length, 4);
    header.write('WEBP', 8, 4, 'latin1');
    const crafted = Buffer.concat([header, body]);

    expect(await extractPhotoMetadataFromBuffer(crafted)).to.deep.equal(empty);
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
