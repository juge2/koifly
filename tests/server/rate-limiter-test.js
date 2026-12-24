import { expect } from 'chai';
import Hapi from '@hapi/hapi';
import { RateLimiter, createRateLimitGuard } from '../../src/server/helpers/rate-limiter';
import errorTypes from '../../src/errors/error-types';


describe('rate limiter helpers', () => {
  it('allows requests up to the limit and reports retry-after', () => {
    let now = 1000;
    const limiter = new RateLimiter({
      windowMs: 10000,
      max: 2,
      now: () => now
    });

    expect(limiter.consume('ip:1').allowed).to.equal(true);
    expect(limiter.consume('ip:1').allowed).to.equal(true);
    const blocked = limiter.consume('ip:1');
    expect(blocked.allowed).to.equal(false);
    expect(blocked.retryAfter).to.equal(10);

    now += 10001;
    expect(limiter.consume('ip:1').allowed).to.equal(true);
  });

  it('evicts entries when over maxEntries', () => {
    const limiter = new RateLimiter({
      windowMs: 10000,
      max: 5,
      maxEntries: 2
    });
    limiter.consume('a');
    limiter.consume('b');
    limiter.consume('c');
    expect(limiter.entries.size).to.equal(2);
  });

  it('returns 429 with Retry-After from a Hapi prerequisite', async () => {
    const limiter = new RateLimiter({ windowMs: 60000, max: 1 });
    const guard = createRateLimitGuard({ limiter, key: () => 'same-key' });
    const server = Hapi.server();
    let handlerCalls = 0;
    server.route({
      method: 'GET',
      path: '/limited',
      options: {
        pre: [ guard ]
      },
      handler: () => {
        handlerCalls++;
        return { ok: true };
      }
    });
    await server.initialize();
    try {
      const first = await server.inject({ method: 'GET', url: '/limited' });
      expect(first.statusCode).to.equal(200);

      const second = await server.inject({ method: 'GET', url: '/limited' });
      expect(second.statusCode).to.equal(429);
      expect(second.headers['retry-after']).to.be.a('string');
      expect(second.result.error.type).to.equal(errorTypes.RATE_LIMITED);
      expect(handlerCalls).to.equal(1);
    } finally {
      await server.stop();
    }
  });
});
