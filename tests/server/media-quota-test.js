/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import Sinon from 'sinon';
import Media from '../../src/orm/models/media';
import { getMediaQuota, withPilotMediaLock } from '../../src/server/helpers/media-quota';
import { parseMediaConfig } from '../../src/server/helpers/media-config';


describe('media quota helpers', () => {
  afterEach(() => {
    Sinon.restore();
  });

  const mediaConfig = parseMediaConfig({
    storages: [ { id: 'main', path: './media' } ],
    defaultQuota: '2GB',
    maxFileSize: '500MB',
    pilotQuota: {
      'pilot@example.com': '5GB'
    }
  }, '/srv');

  it('sums uploaded bytes and applies per-pilot overrides', async () => {
    const sum = Sinon.stub(Media, 'sum').resolves('1024');
    const quota = await getMediaQuota({ id: 2, email: 'PILOT@example.com' }, mediaConfig);

    expect(sum.callCount).to.equal(1);
    const options = sum.firstCall.args[1];
    expect(options.where).to.deep.equal({
      pilotId: 2,
      source: 'upload',
      see: true
    });
    expect(quota).to.deep.equal({
      usedBytes: 1024,
      quotaBytes: 5 * 1024 * 1024 * 1024,
      remainingBytes: 5 * 1024 * 1024 * 1024 - 1024,
      maxFileBytes: 500 * 1024 * 1024
    });
  });

  it('uses the default quota and clamps exhausted usage', async () => {
    Sinon.stub(Media, 'sum').resolves(3 * 1024 * 1024 * 1024);
    const quota = await getMediaQuota({ id: 3, email: 'other@example.com' }, mediaConfig);

    expect(quota.quotaBytes).to.equal(2 * 1024 * 1024 * 1024);
    expect(quota.usedBytes).to.equal(3 * 1024 * 1024 * 1024);
    expect(quota.remainingBytes).to.equal(0);
  });

  it('serializes tasks per pilot', async () => {
    const order = [];
    let releaseFirst;
    const firstGate = new Promise(resolve => {
      releaseFirst = resolve;
    });
    const first = withPilotMediaLock(2, () => {
      order.push('first-start');
      return firstGate.then(() => {
        order.push('first-end');
      });
    });
    const second = withPilotMediaLock(2, () => {
      order.push('second');
    });
    const otherPilot = withPilotMediaLock(3, () => {
      order.push('other-pilot');
    });

    await otherPilot;
    expect(order).to.deep.equal(['first-start', 'other-pilot']);
    releaseFirst();
    await Promise.all([first, second]);
    expect(order).to.deep.equal(['first-start', 'other-pilot', 'first-end', 'second']);
  });
});
