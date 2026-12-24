import { expect } from 'chai';
import Sinon from 'sinon';
import { createServer } from '../../src/server';
import Pilot from '../../src/orm/models/pilots';
import secrets from '../../src/secrets';
import errorTypes from '../../src/errors/error-types';

function setSecret(key, value) {
  secrets[key] = value;
}


describe('server security configuration', () => {
  it('adds hardening headers and leaves Secure/HSTS off for plain HTTP', async () => {
    const server = await createServer({ initMedia: false });
    await server.initialize();
    try {
      const response = await server.inject({ method: 'GET', url: '/api/ping' });
      expect(response.statusCode).to.equal(200);
      expect(response.headers['x-content-type-options']).to.equal('nosniff');
      expect(response.headers['x-frame-options']).to.equal('DENY');
      expect(response.headers['referrer-policy']).to.equal('strict-origin-when-cross-origin');
      expect(response.headers['permissions-policy']).to.include('geolocation=()');
      expect(response.headers['content-security-policy-report-only']).to.include("default-src 'self'");
      expect(response.headers['strict-transport-security']).to.equal(undefined);
      expect(server.states.cookies.koifly.isSecure).to.equal(false);
      expect(server.states.cookies.csrf.isSecure).to.equal(false);
    } finally {
      await server.stop();
    }
  });

  it('marks cookies Secure and sends HSTS when secureCookies is enabled', async () => {
    const originalSecureCookies = secrets.secureCookies;
    setSecret('secureCookies', true);
    let server;
    try {
      server = await createServer({ initMedia: false });
      await server.initialize();
      const response = await server.inject({ method: 'GET', url: '/api/ping' });
      expect(server.states.cookies.koifly.isSecure).to.equal(true);
      expect(server.states.cookies.csrf.isSecure).to.equal(true);
      expect(response.headers['strict-transport-security']).to.contain('max-age=');
    } finally {
      setSecret('secureCookies', originalSecureCookies);
      if (server) {
        await server.stop();
      }
    }
  });

  it('rate limits login attempts before the handler runs', async () => {
    const findOneStub = Sinon.stub(Pilot, 'findOne').resolves(null);
    const server = await createServer({
      initMedia: false,
      rateLimitPolicies: {
        loginIp: { max: 1, windowMs: 60000 },
        loginAccount: { max: 100, windowMs: 60000 }
      }
    });
    await server.initialize();
    try {
      const payload = { email: 'nobody@example.com', password: 'secret' };
      const first = await server.inject({
        method: 'POST',
        url: '/api/login',
        payload,
        remoteAddress: '198.51.100.1'
      });
      expect(first.statusCode).to.equal(200);
      expect(findOneStub.calledOnce).to.equal(true);

      const second = await server.inject({
        method: 'POST',
        url: '/api/login',
        payload,
        remoteAddress: '198.51.100.1'
      });
      expect(second.statusCode).to.equal(429);
      expect(second.result.error.type).to.equal(errorTypes.RATE_LIMITED);
      expect(findOneStub.calledOnce).to.equal(true);
    } finally {
      await server.stop();
      Sinon.restore();
    }
  });

  it('applies the global API limit and trusts forwarded IPs only from configured proxies', async () => {
    const originalProxies = secrets.trustedProxies;
    setSecret('trustedProxies', [ '127.0.0.1' ]);
    const server = await createServer({
      initMedia: false,
      rateLimitPolicies: {
        api: { max: 1, windowMs: 60000 }
      }
    });
    await server.initialize();
    try {
      const first = await server.inject({
        method: 'GET',
        url: '/api/ping',
        remoteAddress: '127.0.0.1',
        headers: { 'x-forwarded-for': '203.0.113.1' }
      });
      expect(first.statusCode).to.equal(200);

      const blocked = await server.inject({
        method: 'GET',
        url: '/api/ping',
        remoteAddress: '127.0.0.1',
        headers: { 'x-forwarded-for': '203.0.113.1' }
      });
      expect(blocked.statusCode).to.equal(429);

      const otherClient = await server.inject({
        method: 'GET',
        url: '/api/ping',
        remoteAddress: '127.0.0.1',
        headers: { 'x-forwarded-for': '203.0.113.2' }
      });
      expect(otherClient.statusCode).to.equal(200);
    } finally {
      setSecret('trustedProxies', originalProxies);
      await server.stop();
    }
  });
});
