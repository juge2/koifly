import { expect } from 'chai';
import Hapi from '@hapi/hapi';
import checkCsrfToken from '../../src/server/auth-handlers/check-csrf-token';
import errorTypes from '../../src/errors/error-types';


describe('checkCsrfToken prerequisite', () => {
  let server;
  let handlerCalls;

  beforeEach(async () => {
    handlerCalls = 0;
    server = Hapi.server();
    server.state('csrf', {
      encoding: 'none',
      isHttpOnly: false,
      isSecure: false,
      path: '/'
    });
    server.route({
      method: 'POST',
      path: '/protected',
      options: {
        pre: [ checkCsrfToken ]
      },
      handler: () => {
        handlerCalls++;
        return { ok: true };
      }
    });
    await server.initialize();
  });

  afterEach(async () => {
    await server.stop();
  });

  it('stops the route handler when the csrf token does not match', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/protected',
      payload: { csrf: 'wrong' },
      headers: { cookie: 'csrf=right' }
    });

    expect(handlerCalls).to.equal(0);
    expect(response.result.error.type).to.equal(errorTypes.INVALID_CSRF_TOKEN);
    expect(response.headers['set-cookie']).to.be.an('array');
    expect(response.headers['set-cookie'][0]).to.contain('csrf=');
  });

  it('continues to the route handler when the csrf token matches', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/protected',
      payload: { csrf: 'right' },
      headers: { cookie: 'csrf=right' }
    });

    expect(handlerCalls).to.equal(1);
    expect(response.statusCode).to.equal(200);
    expect(response.result).to.deep.equal({ ok: true });
  });
});
