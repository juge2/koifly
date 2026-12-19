import { expect } from 'chai';
import {
  getPilotQuotaBytes,
  getMediaTypeForMimeType,
  isAllowedMediaMimeType,
  parseMediaConfig
} from '../../src/server/helpers/media-config';


describe('media config parsing', () => {
  it('parses storage paths, quotas and MIME types', () => {
    const config = parseMediaConfig({
      storages: [
        { id: 'main', type: 'local', path: './media' },
        { id: 'archive', path: '/mnt/archive' }
      ],
      defaultQuota: '2GB',
      maxFileSize: '500MB',
      pilotQuota: {
        'Pilot@Example.com': '10 GB'
      },
      allowedMimeTypes: ['image/jpeg', 'VIDEO/MP4', 'image/jpeg']
    }, '/srv/koifly');

    expect(config.storages).to.deep.equal([
      { id: 'main', type: 'local', path: '/srv/koifly/media' },
      { id: 'archive', type: 'local', path: '/mnt/archive' }
    ]);
    expect(config.defaultQuotaBytes).to.equal(2 * 1024 * 1024 * 1024);
    expect(config.maxFileBytes).to.equal(500 * 1024 * 1024);
    expect(config.pilotQuotaBytes).to.deep.equal({
      'pilot@example.com': 10 * 1024 * 1024 * 1024
    });
    expect(config.allowedMimeTypes).to.deep.equal(['image/jpeg', 'video/mp4']);
  });

  it('derives storage ids when omitted and applies defaults', () => {
    const config = parseMediaConfig({
      storages: [ { path: 'uploads' } ]
    }, '/srv/koifly');

    expect(config.storages).to.deep.equal([
      { id: 'local-1', type: 'local', path: '/srv/koifly/uploads' }
    ]);
    expect(config.defaultQuotaBytes).to.equal(2 * 1024 * 1024 * 1024);
    expect(config.maxFileBytes).to.equal(500 * 1024 * 1024);
    expect(config.allowedMimeTypes).to.include('image/jpeg');
    expect(config.allowedMimeTypes).to.include('video/mp4');
  });

  it('rejects invalid media configuration', () => {
    expect(() => parseMediaConfig(null, '/srv')).to.throw(/Missing media configuration/);
    expect(() => parseMediaConfig({ storages: [] }, '/srv')).to.throw(/at least one storage/);
    expect(() => parseMediaConfig({
      storages: [ { id: 'main', type: 's3', path: 'bucket' } ]
    }, '/srv')).to.throw(/Unsupported media storage type/);
    expect(() => parseMediaConfig({
      storages: [{ id: 'main', path: 'a' }, { id: 'main', path: 'b' }]
    }, '/srv')).to.throw(/Duplicate/);
    expect(() => parseMediaConfig({
      storages: [ { id: 'bad id', path: 'a' } ]
    }, '/srv')).to.throw(/Invalid media storage id/);
    expect(() => parseMediaConfig({
      storages: [ { id: 'main', path: 'a' } ],
      defaultQuota: '0GB'
    }, '/srv')).to.throw(/defaultQuota/);
    expect(() => parseMediaConfig({
      storages: [ { id: 'main', path: 'a' } ],
      pilotQuota: { 'pilot@example.com': '0MB' }
    }, '/srv')).to.throw(/pilotQuota/);
    expect(() => parseMediaConfig({
      storages: [ { id: 'main', path: 'a' } ],
      allowedMimeTypes: []
    }, '/srv')).to.throw(/allowedMimeTypes/);
  });

  it('resolves per-pilot quota overrides', () => {
    const config = parseMediaConfig({
      storages: [ { id: 'main', path: 'a' } ],
      defaultQuota: '2GB',
      pilotQuota: { 'pilot@example.com': '4GB' }
    }, '/srv');

    expect(getPilotQuotaBytes(config, { email: 'PILOT@example.com' }))
      .to.equal(4 * 1024 * 1024 * 1024);
    expect(getPilotQuotaBytes(config, { email: 'other@example.com' }))
      .to.equal(2 * 1024 * 1024 * 1024);
    expect(getPilotQuotaBytes(config, null)).to.equal(2 * 1024 * 1024 * 1024);
  });

  it('checks allowed MIME types and infers media type', () => {
    const config = parseMediaConfig({
      storages: [ { id: 'main', path: 'a' } ],
      allowedMimeTypes: ['image/jpeg', 'video/mp4']
    }, '/srv');

    expect(isAllowedMediaMimeType(config, 'image/jpeg')).to.equal(true);
    expect(isAllowedMediaMimeType(config, 'IMAGE/JPEG; charset=x')).to.equal(true);
    expect(isAllowedMediaMimeType(config, 'image/gif')).to.equal(false);
    expect(getMediaTypeForMimeType('video/mp4')).to.equal('video');
  });
});
