import { expect } from 'chai';
import Sinon from 'sinon';
import BcryptPromise from '../../src/utils/bcrypt-promise';
import checkAuthCookie from '../../src/server/auth-handlers/check-auth-cookie';
import {
  CookieAuth,
  SESSION_COOKIE_NAME,
  createSessionScheme
} from '../../src/server/auth-handlers/session-auth';
import {
  SESSION_VERSION,
  createSessionCookie,
  shouldRenewSession,
  verifySessionToken
} from '../../src/server/helpers/session-token';
import Pilot from '../../src/orm/models/pilots';
import { createServer } from '../../src/server';


const { cookieLifeTime } = require('../../src/secrets');
const DAY_MS = 24 * 60 * 60 * 1000;


function pilotRecord() {
  return {
    id: 7,
    password: 'password-hash',
    uiState: null,
    get(key) {
      return this[key];
    }
  };
}


describe('session token helpers', () => {
  it('creates and verifies password-bound HMAC tokens', () => {
    const cookie = createSessionCookie(7, 'password-hash', {
      now: 1000,
      lifetime: 100000
    });

    expect(cookie.version).to.equal(SESSION_VERSION);
    expect(verifySessionToken(cookie, 'password-hash')).to.equal(true);
    expect(verifySessionToken(cookie, 'changed-hash')).to.equal(false);
    expect(verifySessionToken(Object.assign({}, cookie, { userId: 8 }), 'password-hash'))
      .to.equal(false);
    expect(verifySessionToken(Object.assign({}, cookie, { token: '0'.repeat(64) }), 'password-hash'))
      .to.equal(false);
  });

  it('renews cookies at most once per day or half the lifetime', () => {
    const now = Date.now();
    const fresh = createSessionCookie(7, 'hash', { now, lifetime: cookieLifeTime });
    expect(shouldRenewSession(fresh, now)).to.equal(false);

    const old = createSessionCookie(7, 'hash', {
      now: now - DAY_MS - 1000,
      lifetime: cookieLifeTime
    });
    expect(shouldRenewSession(old, now)).to.equal(true);
  });
});


describe('checkAuthCookie', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('accepts a fresh v2 cookie without bcrypt or renewal', async () => {
    Sinon.stub(Pilot, 'findByPk').resolves(pilotRecord());
    const compareStub = Sinon.stub(BcryptPromise, 'compare');
    const cookieAuth = { set: Sinon.spy() };
    const session = createSessionCookie(7, 'password-hash', {
      now: Date.now(),
      lifetime: cookieLifeTime
    });

    const result = await checkAuthCookie({ cookieAuth }, session);

    expect(result.isValid).to.equal(true);
    expect(result.credentials.userId).to.equal(7);
    expect(compareStub.called).to.equal(false);
    expect(cookieAuth.set.called).to.equal(false);
  });

  it('renews an old v2 cookie', async () => {
    Sinon.stub(Pilot, 'findByPk').resolves(pilotRecord());
    const cookieAuth = { set: Sinon.spy() };
    const session = createSessionCookie(7, 'password-hash', {
      now: Date.now() - DAY_MS - 5000,
      lifetime: cookieLifeTime
    });

    const result = await checkAuthCookie({ cookieAuth }, session);

    expect(result.isValid).to.equal(true);
    expect(cookieAuth.set.calledOnce).to.equal(true);
    const renewed = cookieAuth.set.firstCall.args[0];
    expect(renewed.version).to.equal(SESSION_VERSION);
    expect(renewed.expiryDate).to.be.above(session.expiryDate);
    expect(verifySessionToken(renewed, 'password-hash')).to.equal(true);
  });

  it('accepts a legacy bcrypt cookie once and upgrades it', async () => {
    Sinon.stub(Pilot, 'findByPk').resolves(pilotRecord());
    const expiryDate = Date.now() + DAY_MS;
    const compareStub = Sinon.stub(BcryptPromise, 'compare').resolves();
    const cookieAuth = { set: Sinon.spy() };

    const result = await checkAuthCookie({ cookieAuth }, {
      userId: 7,
      expiryDate,
      hash: 'legacy-bcrypt-hash'
    });

    expect(result.isValid).to.equal(true);
    expect(compareStub.calledOnce).to.equal(true);
    expect(compareStub.firstCall.args).to.deep.equal([
      expiryDate.toString() + 'password-hash',
      'legacy-bcrypt-hash'
    ]);
    expect(cookieAuth.set.calledOnce).to.equal(true);
    expect(cookieAuth.set.firstCall.args[0].version).to.equal(SESSION_VERSION);
  });

  it('rejects a cookie with a mismatched token', async () => {
    Sinon.stub(Pilot, 'findByPk').resolves(pilotRecord());
    const cookieAuth = { set: Sinon.spy() };
    const session = createSessionCookie(7, 'old-hash', {
      now: Date.now(),
      lifetime: cookieLifeTime
    });

    const result = await checkAuthCookie({ cookieAuth }, session);

    expect(result).to.deep.equal({ isValid: false, clearCookie: true });
    expect(cookieAuth.set.called).to.equal(false);
  });

  it('rejects so a database failure can surface as 503', async () => {
    Sinon.stub(Pilot, 'findByPk').rejects(new Error('database unavailable'));
    const session = createSessionCookie(7, 'password-hash', {
      now: Date.now(),
      lifetime: cookieLifeTime
    });

    let error = null;
    try {
      await checkAuthCookie({ cookieAuth: { set: () => {} } }, session);
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.an('error');
    expect(error.message).to.contain('database unavailable');
  });

  it('maps database failures in the auth scheme to 503', async () => {
    Sinon.stub(Pilot, 'findByPk').rejects(new Error('database unavailable'));
    const scheme = createSessionScheme();
    const request = {
      state: {
        [SESSION_COOKIE_NAME]: createSessionCookie(7, 'password-hash', {
          now: Date.now(),
          lifetime: cookieLifeTime
        })
      },
      log: Sinon.spy()
    };
    const h = {
      unauthenticated: Sinon.spy(),
      authenticated: Sinon.spy(),
      unstate: Sinon.spy()
    };

    let error = null;
    try {
      await scheme.authenticate(request, h);
    } catch (caught) {
      error = caught;
    }

    expect(error).to.be.an('error');
    expect(error.isBoom).to.equal(true);
    expect(error.output.statusCode).to.equal(503);
    expect(h.unauthenticated.called).to.equal(false);
  });

  it('stores and clears the session cookie through the request decorator', () => {
    const toolkit = {
      state: Sinon.spy(),
      unstate: Sinon.spy()
    };
    const cookieAuth = new CookieAuth();
    cookieAuth.setToolkit(toolkit);

    cookieAuth.set({ userId: 1 });
    cookieAuth.clear();

    expect(toolkit.state.calledOnceWithExactly(SESSION_COOKIE_NAME, { userId: 1 }))
      .to.equal(true);
    expect(toolkit.unstate.calledOnceWithExactly(SESSION_COOKIE_NAME)).to.equal(true);
  });
});

describe('session auth integration', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('returns 503 from a try-auth page when the database is unavailable', async () => {
    const server = await createServer({ initMedia: false });
    await server.initialize();
    try {
      Sinon.stub(Pilot, 'findByPk').rejects(new Error('database unavailable'));
      const formatted = await server.states.format([
        {
          name: SESSION_COOKIE_NAME,
          value: createSessionCookie(7, 'password-hash', {
            now: Date.now(),
            lifetime: cookieLifeTime
          })
        }
      ]);
      const cookieHeader = formatted[0].split(';')[0];

      const response = await server.inject({
        method: 'GET',
        url: '/',
        headers: { cookie: cookieHeader }
      });

      expect(response.statusCode).to.equal(503);
    } finally {
      await server.stop();
    }
  });
});
