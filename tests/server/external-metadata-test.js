import { expect } from 'chai';
import {
  getExternalOriginalUrl,
  isPrivateAddress
} from '../../src/server/media/external-metadata';


describe('external media metadata helpers', () => {
  it('rewrites Nextcloud preview links to the original download link', () => {
    expect(getExternalOriginalUrl('https://cloud.example.com/s/abc123/preview'))
      .to.equal('https://cloud.example.com/s/abc123/download');
    expect(getExternalOriginalUrl('https://cloud.example.com/s/abc123/preview/'))
      .to.equal('https://cloud.example.com/s/abc123/download');
    expect(getExternalOriginalUrl('https://cloud.example.com/index.php/s/abc123/preview'))
      .to.equal('https://cloud.example.com/index.php/s/abc123/download');
    expect(getExternalOriginalUrl('https://cloud.example.com/s/abc123/preview?fileId=7'))
      .to.equal('https://cloud.example.com/s/abc123/download?fileId=7');
    expect(getExternalOriginalUrl('https://example.com/photos/photo.jpg'))
      .to.equal('https://example.com/photos/photo.jpg');
    expect(getExternalOriginalUrl('https://example.com/s/abc123'))
      .to.equal('https://example.com/s/abc123');
  });

  it('detects private, loopback, link-local and reserved addresses', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fd00::1',
      'fe80::1'
    ]) {
      expect(isPrivateAddress(address), address).to.equal(true);
    }

    for (const address of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '2001:4860:4860::8888']) {
      expect(isPrivateAddress(address), address).to.equal(false);
    }
  });
});
