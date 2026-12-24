const CSP_REPORT_ONLY =
  "default-src 'self'; " +
  "base-uri 'self'; " +
  "object-src 'none'; " +
  "frame-ancestors 'none'; " +
  "form-action 'self'; " +
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' " +
    'https://maps.googleapis.com https://maps.gstatic.com https://www.google-analytics.com; ' +
  "style-src 'self' 'unsafe-inline' https:; " +
  "img-src 'self' data: blob: https:; " +
  "font-src 'self' data: https:; " +
  "media-src 'self' blob:; " +
  "connect-src 'self' https:; " +
  "worker-src 'self' blob:; " +
  "child-src 'self' blob:; " +
  "frame-src 'self' https://www.google.com https://maps.google.com";

const BASE_SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  // Start CSP in report-only mode: the app relies on inline scripts, external
  // map providers and Cesium workers, so enforcing it needs browser testing.
  'Content-Security-Policy-Report-Only': CSP_REPORT_ONLY
});

const HSTS_HEADER = 'max-age=31536000';


export function getSecurityConfig(secrets) {
  const secureCookies = secrets.shouldUseSSL === true || secrets.secureCookies === true;
  return {
    secureCookies,
    hsts: secureCookies,
    trustedProxies: Array.isArray(secrets.trustedProxies) ? secrets.trustedProxies : []
  };
}


/**
 * Adds security headers to every response, including Hapi/Boom errors. HSTS
 * is only sent when the site is configured as served over HTTPS.
 * @param {object} securityConfig
 * @returns {object} Hapi onPreResponse extension
 */
export function createSecurityHeadersExtension(securityConfig) {
  const headers = Object.assign({}, BASE_SECURITY_HEADERS);
  if (securityConfig.hsts) {
    headers['Strict-Transport-Security'] = HSTS_HEADER;
  }

  return {
    type: 'onPreResponse',
    method(request, h) {
      const response = request.response;
      if (!response) {
        return h.continue;
      }

      if (response.isBoom) {
        response.output.headers = Object.assign({}, response.output.headers, headers);
        return h.continue;
      }

      if (typeof response.header === 'function') {
        Object.keys(headers).forEach(name => {
          response.header(name, headers[name]);
        });
      }

      return h.continue;
    }
  };
}
