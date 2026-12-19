import dns from 'dns';
import http from 'http';
import https from 'https';
import net from 'net';
import { extractPhotoMetadataFromBuffer } from './metadata';


const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const HEADER_RANGE_BYTES = 256 * 1024;
const USER_AGENT = 'KoiflyExternalMediaMetadata/1.0';


function isPrivateIpv4(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 ||
    parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) {
    return true;
  }
  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 192 && (b === 0 || b === 168)) {
    return true;
  }
  if (a === 198 && (b === 18 || b === 19 || b === 51)) {
    return true;
  }
  if (a === 203 && b === 0) {
    return true;
  }
  if (a >= 224) {
    return true;
  }
  return false;
}


function isPrivateIpv6(address) {
  const text = address.toLowerCase().split('%')[0];
  if (text === '::' || text === '::1') {
    return true;
  }
  if (text.startsWith('::ffff:')) {
    return isPrivateIpv4(text.slice(7));
  }
  if (/^f[cd][0-9a-f]{2}:/.test(text)) {
    return true;
  }
  if (/^fe[89ab][0-9a-f]:/.test(text)) {
    return true;
  }
  if (/^ff[0-9a-f]{2}:/.test(text)) {
    return true;
  }
  return false;
}


/**
 * Returns true for loopback, private, link-local and other non-public
 * addresses that external media links must never resolve to.
 * @param {string} address
 * @returns {boolean}
 */
export function isPrivateAddress(address) {
  const version = net.isIP(address);
  if (version === 4) {
    return isPrivateIpv4(address);
  }
  if (version === 6) {
    return isPrivateIpv6(address);
  }
  return true;
}


function lookupPublicAddress(hostname, options, callback) {
  const all = Boolean(options && options.all);
  dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) {
      callback(error);
      return;
    }
    const list = Array.isArray(addresses) ? addresses : [];
    if (!list.length) {
      callback(new Error('Could not resolve the external media host.'));
      return;
    }
    if (list.some(entry => isPrivateAddress(entry.address))) {
      callback(new Error('External media links must point to a public address.'));
      return;
    }
    if (all) {
      callback(null, list);
    } else {
      callback(null, list[0].address, list[0].family);
    }
  });
}


/**
 * Turns a Nextcloud/ownCloud public share preview link into the link that
 * serves the original file, which is where EXIF metadata lives.
 * @param {string} url
 * @returns {string}
 */
export function getExternalOriginalUrl(url) {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/^(.*\/s\/[^/]+\/)preview\/?$/i);
    if (!match) {
      return url;
    }
    parsed.pathname = `${match[1]}download`;
    return parsed.toString();
  } catch (error) {
    return url;
  }
}


function requestImageBuffer(url, redirectsLeft) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(new Error('External media link is not a valid URL.'));
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      reject(new Error('External media link must use http or https.'));
      return;
    }
    if (parsed.username || parsed.password) {
      reject(new Error('External media link must not contain credentials.'));
      return;
    }
    const literalAddress = parsed.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(literalAddress) && isPrivateAddress(literalAddress)) {
      reject(new Error('External media links must point to a public address.'));
      return;
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const request = transport.request({
      method: 'GET',
      hostname: parsed.hostname,
      port: parsed.port || undefined,
      path: `${parsed.pathname}${parsed.search}`,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'image/*',
        Range: `bytes=0-${HEADER_RANGE_BYTES - 1}`
      },
      lookup: lookupPublicAddress
    }, response => {
      const status = response.statusCode || 0;

      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        if (redirectsLeft <= 0) {
          reject(new Error('External media link redirected too many times.'));
          return;
        }
        let next;
        try {
          next = new URL(response.headers.location, parsed).toString();
        } catch (error) {
          reject(new Error('External media link redirected to an invalid URL.'));
          return;
        }
        resolve(requestImageBuffer(next, redirectsLeft - 1));
        return;
      }

      if (status !== 200 && status !== 206) {
        response.resume();
        reject(new Error(`External media link returned HTTP ${status}.`));
        return;
      }

      const contentType = String(response.headers['content-type'] || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        response.resume();
        reject(new Error('External media link did not return an image.'));
        return;
      }

      const declaredLength = Number(response.headers['content-length']);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
        response.resume();
        reject(new Error('External image is too large to read metadata from.'));
        return;
      }

      const chunks = [];
      let total = 0;
      response.on('data', chunk => {
        total += chunk.length;
        if (total > MAX_RESPONSE_BYTES) {
          response.destroy();
          reject(new Error('External image is too large to read metadata from.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve(Buffer.concat(chunks)));
      response.on('error', reject);
    });

    request.setTimeout(REQUEST_TIMEOUT_MS, () => {
      request.destroy(new Error('External media link timed out.'));
    });
    request.on('error', reject);
    request.end();
  });
}


/**
 * Downloads the first bytes of an external photo and extracts its EXIF data.
 * Nextcloud-style preview links are rewritten to the original download link
 * because previews are served without metadata.
 * @param {string} url
 * @returns {Promise.<{metadata: object, resolvedUrl: string}>}
 */
export async function extractExternalPhotoMetadata(url) {
  const candidates = [];
  const originalUrl = getExternalOriginalUrl(url);
  if (originalUrl !== url) {
    candidates.push(originalUrl);
  }
  candidates.push(url);

  let lastError = null;
  for (const candidate of candidates) {
    try {
      const buffer = await requestImageBuffer(candidate, MAX_REDIRECTS);
      const metadata = await extractPhotoMetadataFromBuffer(buffer);
      return { metadata, resolvedUrl: candidate };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error('Could not read the external media link.');
}


export default {
  extractExternalPhotoMetadata,
  getExternalOriginalUrl,
  isPrivateAddress
};
