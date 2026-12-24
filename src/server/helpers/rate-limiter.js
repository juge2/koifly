import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';


export const RATE_LIMIT_ERROR_MESSAGE = 'Too many requests. Please try again later.';

/**
 * In-memory fixed-window rate limiter. Each key gets `max` requests per
 * `windowMs`; entries expire automatically and memory use is bounded.
 */
export class RateLimiter {
  /**
   * @param {object} options
   * @param {number} options.windowMs
   * @param {number} options.max
   * @param {number} [options.maxEntries]
   * @param {function(): number} [options.now]
   */
  constructor({ windowMs, max, maxEntries = 10000, now = Date.now }) {
    if (!(windowMs > 0) || !(max > 0)) {
      throw new Error('RateLimiter requires positive windowMs and max values');
    }

    this.windowMs = windowMs;
    this.max = max;
    this.maxEntries = maxEntries;
    this.now = now;
    this.entries = new Map();
  }

  /**
   * Records a request for a key.
   * @param {string} key
   * @returns {{allowed: boolean, retryAfter: number, remaining: number, resetAt: number}}
   */
  consume(key) {
    const now = this.now();
    let entry = this.entries.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = {
        count: 0,
        resetAt: now + this.windowMs
      };
      this.entries.set(key, entry);
    }

    entry.count++;

    if (this.entries.size > this.maxEntries) {
      this.prune(now);
    }

    if (entry.count > this.max) {
      return {
        allowed: false,
        retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
        remaining: 0,
        resetAt: entry.resetAt
      };
    }

    return {
      allowed: true,
      retryAfter: 0,
      remaining: this.max - entry.count,
      resetAt: entry.resetAt
    };
  }

  /**
   * Removes expired entries and evicts oldest entries if still over capacity.
   * @param {number} [now]
   */
  prune(now = this.now()) {
    const expiredKeys = [];
    this.entries.forEach((entry, key) => {
      if (entry.resetAt <= now) {
        expiredKeys.push(key);
      }
    });
    expiredKeys.forEach(key => this.entries.delete(key));

    if (this.entries.size > this.maxEntries) {
      const excess = this.entries.size - this.maxEntries;
      let removed = 0;
      for (const key of this.entries.keys()) {
        this.entries.delete(key);
        removed++;
        if (removed >= excess) {
          break;
        }
      }
    }
  }

  reset() {
    this.entries.clear();
  }
}


/**
 * Creates a Hapi prerequisite that limits requests by a key extracted from
 * the request. Denied requests return 429 with a Retry-After header.
 * @param {object} options
 * @param {RateLimiter} options.limiter
 * @param {function(object): string} options.key
 * @param {string} [options.message]
 * @returns {function(object, object): object}
 */
export function createRateLimitGuard({ limiter, key, message = RATE_LIMIT_ERROR_MESSAGE }) {
  return (request, h) => {
    const keyValue = typeof key === 'function' ? key(request) : String(key);
    const result = limiter.consume(keyValue);

    if (result.allowed) {
      return h.continue;
    }

    const response = h
      .response({
        error: new KoiflyError(errorTypes.RATE_LIMITED, message)
      })
      .code(429);
    response.header('Retry-After', String(result.retryAfter));
    return response.takeover();
  };
}
