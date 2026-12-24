import { expect } from 'chai';


describe('server creation', () => {
  it('exports createServer and can answer requests without starting the listener', async () => {
    const { createServer } = require('../../src/server');
    const server = await createServer({ initMedia: false });
    await server.initialize();
    try {
      const response = await server.inject({ method: 'GET', url: '/api/ping' });
      expect(response.statusCode).to.equal(200);
      expect(response.payload).to.equal('pong');
    } finally {
      await server.stop();
    }
  });
});
