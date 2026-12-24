const STATIC_PREFIX = '/static/';
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';


/**
 * @param {string} pathname
 * @param {boolean} isProduction
 * @returns {string|null}
 */
export function getStaticCacheControl(pathname, isProduction) {
  if (typeof pathname !== 'string' || pathname.indexOf(STATIC_PREFIX) !== 0) {
    return null;
  }

  if (pathname.indexOf('/static/build/') === 0) {
    return isProduction ? IMMUTABLE_CACHE : 'no-cache';
  }

  if (pathname.indexOf('/static/cesium/') === 0) {
    // Versioned Cesium paths are immutable in production; older/plain paths
    // fall back to a shorter cache lifetime.
    if (/^\/static\/cesium\/[^/]+\//.test(pathname)) {
      return IMMUTABLE_CACHE;
    }
    return 'public, max-age=86400';
  }

  if (pathname.indexOf('/static/icons/') === 0) {
    return 'public, max-age=604800';
  }

  return 'public, max-age=3600';
}


export function createStaticCacheExtension(isProduction) {
  return {
    type: 'onPreResponse',
    method(request, h) {
      const cacheControl = getStaticCacheControl(request.path, isProduction);
      if (!cacheControl) {
        return h.continue;
      }

      const response = request.response;
      if (!response) {
        return h.continue;
      }

      if (response.isBoom) {
        if (response.output.statusCode < 400) {
          response.output.headers['cache-control'] = cacheControl;
        }
        return h.continue;
      }

      if (response.statusCode >= 400) {
        return h.continue;
      }

      if (typeof response.header === 'function') {
        response.header('Cache-Control', cacheControl);
      }
      return h.continue;
    }
  };
}
