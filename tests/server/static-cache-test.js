import { expect } from 'chai';
import { getStaticCacheControl } from '../../src/server/helpers/static-cache';


describe('static asset cache headers', () => {
  it('marks hashed production bundles immutable', () => {
    expect(getStaticCacheControl('/static/build/app-abc123.js', true))
      .to.equal('public, max-age=31536000, immutable');
    expect(getStaticCacheControl('/static/build/app-abc123.js', false)).to.equal('no-cache');
  });

  it('caches versioned Cesium assets immutably and unversioned shorter', () => {
    expect(getStaticCacheControl('/static/cesium/1.147.0/Cesium.js', true))
      .to.equal('public, max-age=31536000, immutable');
    expect(getStaticCacheControl('/static/cesium/Cesium.js', true))
      .to.equal('public, max-age=86400');
  });

  it('uses finite cache lifetimes for icons and ignores API routes', () => {
    expect(getStaticCacheControl('/static/icons/logo.png', true))
      .to.equal('public, max-age=604800');
    expect(getStaticCacheControl('/api/ping', true)).to.equal(null);
  });
});
