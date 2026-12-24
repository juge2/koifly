'use strict';

const secrets = {
  // public data which is different on production and development
  domain: 'www.example.com',
  bareDomain: 'example.com',
  protocol: 'http',
  port: {
    https: 443,
    http: 80
  },

  // your DB config
  // Admin user is used for initial tables creation (has CREATE, ALTER, DROP privileges)
  dbAdmin: {
    database: 'database-name',
    mysqlUser: 'adminUser',
    mysqlPassword: 'very-very-safe-password',
    mysqlHost: 'host'
  },

  // This mysql user will be used by app to update db (only UPDATE, INSERT privileges)
  dbApp: {
    database: 'database-name',
    mysqlUser: 'appUser',
    mysqlPassword: 'very-safe-password',
    mysqlHost: 'host'
  },

  // your auth cookie config
  bcryptRounds: 10,
  cookiePassword: 'replace-with-safe-password-at-least-32-chars', // must be min 32 char long
  cookieLifeTime: 1000 * 60 * 60 * 24 * 30, // one month

  // your mail agent config
  mailgunHost: 'smtp.mailgun.org',
  mailgunLogin: 'mailgun-login',
  mailgunPassword: 'mailgun-password',

  // your google maps api key which is restricted to your server IP address
  // to be used on the backend.
  // For development, you can use the same unrestricted key as for the frontend.
  googleServerSideApiKey: 'key',

  // Media uploads: files are stored on local filesystem storages and served
  // through authenticated API routes. Quotas accept human-readable sizes
  // (B, KB, MB, GB, TB). External media links do not count against quota.
  // `id` is optional for a single storage, but recommended; existing records
  // refer to files by storage id, so moving a storage to another disk/path
  // only requires moving the folder and updating `path`.
  media: {
    storages: [
      { id: 'main', type: 'local', path: './media' }
    ],
    defaultQuota: '2GB',
    maxFileSize: '500MB',
    // Optional per-pilot overrides keyed by pilot email:
    // pilotQuota: {
    //   'pilot@example.com': '10GB'
    // },
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'video/mp4',
      'video/quicktime',
      'video/webm'
    ]
  },

  // your google analytics tracking id
  googleTrackingId: 'UI-*******-**', // empty string to disable tracking script

  // HTTPS/proxy hardening settings.
  // In production behind nginx (TLS terminated by the proxy), set secureCookies
  // to true and list only the proxy IP address(es)/CIDR(s) allowed to supply
  // X-Forwarded-For. X-Forwarded-For is ignored from all other connections.
  // Leave both disabled for plain HTTP development.
  secureCookies: false,
  trustedProxies: [], // IPs or CIDRs, e.g. [ '127.0.0.1', '::1' ] for local nginx

  // SSL assets
  shouldUseSSL: false, // true for production server with SSL certificate
  sslKeyFileName: 'absolute-path-to-your-private-key',
  sslCrtFileName: 'absolute-path-to-your-ssl-certificate',
  sslIntermediateCrtFileName: 'absolute-path-to-your-ssl-intermediate-certificate',
  sslRootCrtFileName: 'absolute-path-to-your-ssl-root-certificate',

  shouldConfirmACMEChallenge: false, // true for production server with Automated Certificate Management Environment
  sslACMEChallengeDir: 'path-to-your-acme-challenge-directory-from-web-root-directory'
};


module.exports = secrets;
