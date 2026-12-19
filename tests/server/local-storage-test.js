/* eslint-disable no-unused-expressions */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { expect } from 'chai';
import errorTypes from '../../src/errors/error-types';
import LocalStorage from '../../src/server/media/local-storage';


describe('LocalStorage media driver', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'koifly-media-test-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('streams an upload to staging and only exposes it after commit', async () => {
    const storage = new LocalStorage({ id: 'main', path: root });
    await storage.init();
    const data = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);

    const upload = await storage.createUpload('pilots/2/flights/3/photo.jpg', Readable.from([ data ]), {
      maxBytes: 100
    });
    expect(upload.sizeBytes).to.equal(data.length);
    expect(await storage.stat('pilots/2/flights/3/photo.jpg')).to.equal(null);

    await upload.commit();
    const stat = await storage.stat('pilots/2/flights/3/photo.jpg');
    expect(stat.size).to.equal(data.length);

    const chunks = [];
    const stream = await storage.createReadStream('pilots/2/flights/3/photo.jpg', {
      start: 1,
      end: 3
    });
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    expect(Buffer.concat(chunks)).to.deep.equal(data.slice(1, 4));

    expect(await storage.delete('pilots/2/flights/3/photo.jpg')).to.equal(true);
    expect(await storage.stat('pilots/2/flights/3/photo.jpg')).to.equal(null);
    expect(await storage.delete('pilots/2/flights/3/photo.jpg')).to.equal(false);
  });

  it('aborts uploads without leaving a final or staging file', async () => {
    const storage = new LocalStorage({ id: 'main', path: root });
    const upload = await storage.createUpload('pilots/2/flights/3/photo.jpg', Readable.from([
      Buffer.from('data')
    ]));
    await upload.abort();
    expect(await storage.stat('pilots/2/flights/3/photo.jpg')).to.equal(null);
    const stagingFiles = fs.readdirSync(path.join(root, '.staging'));
    expect(stagingFiles).to.have.length(0);
  });

  it('rejects uploads larger than maxBytes', async () => {
    const storage = new LocalStorage({ id: 'main', path: root });
    let error = null;
    try {
      await storage.createUpload('pilots/2/flights/3/big.bin', Readable.from([
        Buffer.alloc(10),
        Buffer.alloc(10)
      ]), { maxBytes: 15 });
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.ok;
    expect(error.type).to.equal(errorTypes.FILE_TOO_LARGE);
    expect(await storage.stat('pilots/2/flights/3/big.bin')).to.equal(null);
    expect(fs.readdirSync(path.join(root, '.staging'))).to.have.length(0);
  });

  it('rejects path traversal keys', async () => {
    const storage = new LocalStorage({ id: 'main', path: root });
    await storage.init();
    let error = null;
    try {
      storage.resolveKey('../escape.jpg');
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.ok;
    expect(error.type).to.equal(errorTypes.MEDIA_STORAGE_ERROR);
  });

  it('cleans stale staging files on init', async () => {
    const staging = path.join(root, '.staging');
    fs.mkdirSync(staging, { recursive: true });
    const stale = path.join(staging, 'stale.part');
    fs.writeFileSync(stale, 'old');
    const oldTime = new Date(Date.now() - 48 * 60 * 60 * 1000);
    fs.utimesSync(stale, oldTime, oldTime);

    const storage = new LocalStorage({ id: 'main', path: root });
    await storage.init();
    expect(fs.existsSync(stale)).to.equal(false);
  });
});
