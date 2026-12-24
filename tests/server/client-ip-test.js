import { expect } from 'chai';
import {
  createClientIpResolver,
  createTrustedProxyMatcher,
  normalizeIpAddress
} from '../../src/server/helpers/client-ip';


function requestFrom(remoteAddress, forwardedFor) {
  return {
    info: { remoteAddress },
    headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor }
  };
}


describe('client IP resolution', () => {
  it('normalizes IPv4-mapped IPv6 and bracketed addresses', () => {
    expect(normalizeIpAddress('::ffff:127.0.0.1')).to.equal('127.0.0.1');
    expect(normalizeIpAddress('[2001:DB8::1]')).to.equal('2001:db8::1');
    expect(normalizeIpAddress('fe80::1%eth0')).to.equal('fe80::1');
    expect(normalizeIpAddress('not-an-ip')).to.equal(null);
  });

  it('matches exact addresses and IPv4/IPv6 CIDR ranges', () => {
    const matcher = createTrustedProxyMatcher(['127.0.0.1', '10.0.0.0/8', '2001:db8::/32']);
    expect(matcher('127.0.0.1')).to.equal(true);
    expect(matcher('::ffff:127.0.0.1')).to.equal(true);
    expect(matcher('10.4.5.6')).to.equal(true);
    expect(matcher('11.4.5.6')).to.equal(false);
    expect(matcher('2001:db8::42')).to.equal(true);
    expect(matcher('2001:db9::42')).to.equal(false);
  });

  it('ignores X-Forwarded-For from an untrusted connection', () => {
    const resolve = createClientIpResolver([]);
    expect(resolve(requestFrom('198.51.100.7', '203.0.113.1'))).to.equal('198.51.100.7');
  });

  it('uses the rightmost untrusted address from a trusted proxy', () => {
    const resolve = createClientIpResolver([ '127.0.0.1' ]);
    expect(resolve(requestFrom('127.0.0.1', '203.0.113.1'))).to.equal('203.0.113.1');
    expect(resolve(requestFrom('127.0.0.1', '1.1.1.1, 203.0.113.1'))).to.equal('203.0.113.1');
  });

  it('skips trusted intermediate proxies and rejects malformed chains', () => {
    const resolve = createClientIpResolver(['127.0.0.1', '10.0.0.0/8']);
    expect(resolve(requestFrom('127.0.0.1', '203.0.113.1, 10.0.0.2'))).to.equal('203.0.113.1');
    expect(resolve(requestFrom('127.0.0.1', 'garbage, 10.0.0.2'))).to.equal('127.0.0.1');
  });
});
