'use strict';
/* eslint-disable no-console */

// Perform babel transforms defined in .babelrc (ES6, JSX, etc.) on server-side code
// Note: the options in .babelrc are also used for client-side code
// because we use a babel-loader in webpack config
require('@babel/register');

const config = require('./config/variables');
const fs = require('fs');
const Hapi = require('@hapi/hapi');
const HapiReactViews = require('hapi-react-views');
const Inert = require('@hapi/inert');
const path = require('path');
const secrets = require('./secrets');
const Vision = require('@hapi/vision');
const Url = require('url');

const setAuthCookie = require('./server/helpers/set-auth-cookie').default;
const checkCsrfToken = require('./server/auth-handlers/check-csrf-token').default;
const { CookieAuth, SESSION_COOKIE_NAME, createSessionScheme } = require('./server/auth-handlers/session-auth');

const bulkHandler = require('./server/handlers/bulk-handler').default;
const changePasswordHandler = require('./server/handlers/change-password-handler').default;
const { createRateLimits } = require('./server/rate-limits');
const { createSecurityHeadersExtension, getSecurityConfig } = require('./server/helpers/security-headers');
const { createStaticCacheExtension } = require('./server/helpers/static-cache');
const flightHandler = require('./server/handlers/flight-handler').default;
const flightTerrainHandler = require('./server/handlers/flight-handler').flightTerrainHandler;
const flightXcHandler = require('./server/handlers/flight-xc-handler').default;
const importFlightsHandler = require('./server/handlers/import-flights-handler').default;
const groupHandler = require('./server/handlers/group-handler').default;
const locationHandler = require('./server/handlers/location-handler').default;
const mediaHandler = require('./server/handlers/media-handler').default;
const { getMediaConfig } = require('./server/helpers/media-config');
const { initMediaStorages } = require('./server/media/storage-manager');
const loginHandler = require('./server/handlers/login-handler').default;
const queryHandler = require('./server/handlers/query-handler').default;
const timeZoneHandler = require('./server/handlers/time-zone-handler').default;
const resendAuthTokenHandler = require('./server/handlers/resend-auth-token-handler').default;
const resetPasswordHandler = require('./server/handlers/reset-password-handler').default;
const sendAuthTokenHandler = require('./server/handlers/send-auth-token-handler').default;
const sharedFlightsHandler = require('./server/handlers/shared-flights-handler').default;
const signupHandler = require('./server/handlers/signup-handler').default;
const siteProposalHandler = require('./server/handlers/site-proposal-handler').default;
const uiStateHandler = require('./server/handlers/ui-state-handler').default;

const verifyAuthToken = require('./server/helpers/verify-auth-token').default;


async function createServer(options = {}) {
  const securityConfig = getSecurityConfig(secrets);
  const rateLimits = createRateLimits({
    trustedProxies: securityConfig.trustedProxies,
    policies: options.rateLimitPolicies
  });

  // all connections
  const serverOptions = {
    host: config.server.host,
    port: secrets.shouldUseSSL ? config.server.httpsPort : config.server.httpPort
  };

  // https connection
  if (secrets.shouldUseSSL) {
    serverOptions.tls = {
      key: fs.readFileSync(secrets.sslKeyFileName, 'utf8'),
      cert: fs.readFileSync(secrets.sslCrtFileName, 'utf8')
      // ssl certificate chain (uncomment if your CA cert file doesn't include the full chain)
      // ca: [
      //     fs.readFileSync(secrets.sslIntermediateCrtFileName, 'utf8'),
      //     fs.readFileSync(secrets.sslRootCrtFileName, 'utf8')
      // ]
    };
  }


  const server = Hapi.server(serverOptions);


  const plugins = [
    Inert, // enables serving static files (file and directory handlers)
    Vision // enables rendering views with custom engines (view handler)
  ];
  // Enable proxying requests to webpack dev server (proxy handler)
  if (process.env.NODE_ENV === 'development') {
    const H2o2 = require('@hapi/h2o2');
    plugins.push(H2o2);
  }

  await server.register(plugins);


  // Register session cookie state and authentication scheme. The session
  // token is HMAC-verified against the current password hash without bcrypt.
  server.state(SESSION_COOKIE_NAME, {
    ttl: secrets.cookieLifeTime,
    // domain: null - the domain that cookie was created
    domain: process.env.NODE_ENV === 'development' ? null : config.server.host,
    path: '/',
    isSecure: securityConfig.secureCookies,
    isHttpOnly: true, // auth cookie is unavailable to js
    isSameSite: 'Strict',
    encoding: 'iron',
    password: secrets.cookiePassword,
    ignoreErrors: true,
    strictHeader: true,
    clearInvalid: true
  });

  server.decorate('request', 'cookieAuth', () => new CookieAuth(), { apply: true });
  server.auth.scheme('session-cookie', createSessionScheme);
  server.auth.strategy('session', 'session-cookie');
  server.ext({
    type: 'onPreAuth',
    method: (request, h) => {
      request.cookieAuth.setToolkit(h);
      return h.continue;
    }
  });
  server.ext({
    type: 'onPostAuth',
    method: (request, h) => {
      if (request.auth &&
        request.auth.error &&
        request.auth.error.isBoom &&
        request.auth.error.output &&
        request.auth.error.output.statusCode >= 500
      ) {
        throw request.auth.error;
      }
      return h.continue;
    }
  });


  // Register csrf cookie
  server.state('csrf', {
    ttl: secrets.cookieLifeTime,
    // domain: null - the domain that cookie was created
    domain: process.env.NODE_ENV === 'development' ? null : config.server.host,
    path: '/',
    isSecure: securityConfig.secureCookies,
    isHttpOnly: false, // scrf cookie is available to js
    isSameSite: 'Strict',
    strictHeader: true, // don't allow violations of RFC 6265
    encoding: 'none',
    ignoreErrors: false, // if true – errors are ignored and treated as missing cookie TODO check incorrect csrf behaviour
    clearInvalid: false
  });


  server.ext({
    type: 'onPreAuth',
    method: rateLimits.apiPre
  });
  server.ext(createSecurityHeadersExtension(securityConfig));
  server.ext(createStaticCacheExtension(process.env.NODE_ENV === 'production'));


  // redirect bare-hostname to www-hostname, http to https
  if (secrets.shouldUseSSL) {
    server.ext({
      type: 'onRequest',
      method: (request, h) => {
        const isBareHostname = (request.info.hostname === config.server.bareHost);

        if (isBareHostname) {
          const url = Url.format({
            protocol: config.server.protocol,
            hostname: config.server.host,
            pathname: request.path,
            port: config.server.httpsPort
          });

          return h
            .redirect(url)
            .code(301)
            .takeover();
        }

        return h.continue;
      }
    });
  }


  // Set up server side react views using Vision
  server.views({
    engines: { jsx: HapiReactViews },
    path: config.paths.serverViews
  });


  // Note: only one route will be used to fulfill a request.
  // In case of multiple routes matching the URL, the most "specific" route wins.
  // See http://hapijs.com/api#path-matching-order

  // Serve all files from the assets directory
  // Note: in production this also serves webpack bundles
  server.route({
    method: 'GET',
    path: config.publicPaths.assets + '{path*}',
    handler: {
      directory: {
        path: config.paths.assets,
        index: false,
        listing: false,
        showHidden: false,
        lookupCompressed: true
      }
    }
  });

  // Serve white-listed files from the webRoot directory
  config.server.publicFiles.forEach(filename => {
    server.route({
      method: 'GET',
      path: '/' + filename,
      handler: {
        file: {
          path: path.join(config.paths.webRoot, filename)
        }
      }
    });
  });

  // Serve ACME challenge file from this directory
  if (secrets.shouldConfirmACMEChallenge) {
    server.route({
      method: 'GET',
      path: config.publicPaths.acmeChallenge + '{path*}',
      handler: {
        directory: {
          path: config.paths.acmeChallenge,
          index: false,
          listing: false,
          showHidden: true
        }
      }
    });
  }

  // TODO 404 error page
  // Catch-all
  // server.route({
  //   method: 'GET',
  //   path: '/{path*}',
  //   handler: function (request) {
  //     return 'Hapi catch-all view for /' + encodeURIComponent(request.params.path);
  //   }
  // });

  // App
  server.route({
    method: 'GET',
    path: '/',
    options: {
      auth: {
        strategy: 'session',
        mode: 'try'
      }
    },
    handler: function(request, h) {
      const isLoggedIn = request.auth.isAuthenticated;
      return h.view('about', { isLoggedIn: isLoggedIn }); // about.jsx in ./views
    }
  });

  server.route({
    method: 'GET',
    path: '/{path*}',
    options: {
      auth: {
        strategy: 'session',
        mode: 'try'
      }
    },
    handler: (request, h) => {
      const initialUiState = request.auth.isAuthenticated
        ? {
          pilotId: request.auth.credentials.userId,
          uiState: request.auth.credentials.uiState || null
        }
        : null;
      return h.view('app', { initialUiState });
    }
  });

  server.route({
    method: 'GET',
    path: '/api/data',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ]
    },
    handler: queryHandler
  });

  server.route({
    method: 'POST',
    path: '/api/ui-state',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ],
      payload: {
        maxBytes: 262144
      }
    },
    handler: uiStateHandler
  });

  const mediaConfig = getMediaConfig();

  server.route({
    method: 'GET',
    path: '/api/flights/{flightId}/media',
    options: {
      auth: {
        strategy: 'session',
        mode: 'try'
      },
      pre: [ rateLimits.publicFlightIp ]
    },
    handler: mediaHandler.listFlightMedia
  });

  server.route({
    method: 'POST',
    path: '/api/flights/{flightId}/media',
    options: {
      auth: 'session',
      pre: [
        rateLimits.mediaUploadUser,
        checkCsrfToken
      ],
      payload: {
        output: 'stream',
        parse: false,
        maxBytes: mediaConfig.maxFileBytes,
        timeout: false
      }
    },
    handler: mediaHandler.uploadFlightMedia
  });

  server.route({
    method: 'POST',
    path: '/api/flights/{flightId}/media/external',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ],
      payload: {
        maxBytes: 262144
      }
    },
    handler: mediaHandler.createExternalMedia
  });

  server.route({
    method: 'POST',
    path: '/api/media/external/metadata',
    options: {
      auth: 'session',
      pre: [
        rateLimits.externalMetadataUser,
        checkCsrfToken
      ],
      payload: {
        maxBytes: 262144
      }
    },
    handler: mediaHandler.extractExternalMetadata
  });

  server.route({
    method: 'PATCH',
    path: '/api/media/{mediaId}',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ],
      payload: {
        maxBytes: 262144
      }
    },
    handler: mediaHandler.updateMedia
  });

  server.route({
    method: 'DELETE',
    path: '/api/media/{mediaId}',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ],
      payload: {
        maxBytes: 262144
      }
    },
    handler: mediaHandler.deleteMedia
  });

  server.route({
    method: 'GET',
    path: '/api/media/quota',
    options: {
      auth: 'session'
    },
    handler: mediaHandler.getMediaQuota
  });

  server.route({
    method: 'GET',
    path: '/api/media/{mediaId}/file',
    options: {
      auth: {
        strategy: 'session',
        mode: 'try'
      },
      pre: [ rateLimits.publicFlightIp ]
    },
    handler: mediaHandler.getMediaFile
  });

  server.route({
    method: 'POST',
    path: '/api/data',
    options: {
      auth: 'session',
      pre: [
        rateLimits.dataSaveUser,
        checkCsrfToken
      ],
      payload: {
        maxBytes: 2097152 // 2MB
      }
    },
    handler: queryHandler
  });

  server.route({
    method: 'POST',
    path: '/api/bulk-data',
    options: {
      auth: 'session',
      pre: [
        rateLimits.dataSaveUser,
        checkCsrfToken
      ],
      payload: {
        maxBytes: 262144
      }
    },
    handler: bulkHandler
  });

  server.route({
    method: 'GET',
    path: '/api/flights/{flightId}/xc',
    options: {
      auth: {
        strategy: 'session',
        mode: 'try'
      },
      pre: [ rateLimits.xcUser ]
    },
    handler: flightXcHandler
  });

  server.route({
    method: 'GET',
    path: '/api/flights/{flightId}/terrain',
    options: {
      auth: {
        strategy: 'session',
        mode: 'try'
      },
      pre: [ rateLimits.terrainUser ]
    },
    handler: flightTerrainHandler
  });

  server.route({
    method: 'GET',
    path: '/api/flights/{flightId}',
    options: {
      auth: {
        strategy: 'session',
        mode: 'try'
      },
      pre: [ rateLimits.publicFlightIp ]
    },
    handler: flightHandler
  });

  server.route({
    method: 'GET',
    path: '/api/timezone',
    options: {
      auth: 'session',
      pre: [
        rateLimits.thirdPartyIp,
        rateLimits.thirdPartyUser,
        checkCsrfToken
      ]
    },
    handler: timeZoneHandler
  });

  server.route({
    method: 'GET',
    path: '/api/location',
    options: {
      auth: 'session',
      pre: [
        rateLimits.thirdPartyIp,
        rateLimits.thirdPartyUser,
        checkCsrfToken
      ]
    },
    handler: locationHandler
  });

  server.route({
    method: 'GET',
    path: '/api/site-proposal',
    options: {
      auth: 'session',
      pre: [
        rateLimits.thirdPartyIp,
        rateLimits.thirdPartyUser,
        checkCsrfToken
      ]
    },
    handler: siteProposalHandler
  });

  server.route({
    method: 'POST',
    path: '/api/import-flights',
    options: {
      auth: 'session',
      pre: [
        rateLimits.importUser,
        checkCsrfToken
      ],
      payload: {
        maxBytes: 2097152 // 2MB
      }
    },
    handler: importFlightsHandler
  });

  server.route({
    method: 'GET',
    path: '/api/shared/flights',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ]
    },
    handler: sharedFlightsHandler
  });

  server.route({
    method: 'GET',
    path: '/api/groups/{action*}',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ]
    },
    handler: groupHandler
  });

  server.route({
    method: 'POST',
    path: '/api/groups/{action*}',
    options: {
      auth: 'session',
      pre: [ checkCsrfToken ],
      payload: {
        maxBytes: 262144
      }
    },
    handler: groupHandler
  });

  server.route({
    method: 'POST',
    path: '/api/signup',
    options: {
      pre: [ rateLimits.signupIp ]
    },
    handler: signupHandler
  });

  server.route({
    method: 'GET',
    path: '/api/ping',
    handler: function() {
      return 'pong';
    }
  });

  server.route({
    method: 'POST',
    path: '/api/login',
    options: {
      pre: [
        rateLimits.loginIp,
        rateLimits.loginAccount
      ]
    },
    handler: loginHandler
  });

  server.route({
    method: 'POST',
    path: '/api/logout',
    handler: function(request) {
      request.cookieAuth.clear();
      return JSON.stringify('success');
    }
  });

  server.route({
    method: 'POST',
    path: '/api/change-password',
    options: {
      auth: 'session',
      pre: [
        rateLimits.changePasswordUser,
        checkCsrfToken
      ]
    },
    handler: changePasswordHandler
  });

  server.route({
    method: 'GET',
    path: '/email-verification/{pilotId}/{authToken}',
    options: {
      pre: [
        rateLimits.verifyEmailIp,
        rateLimits.verifyEmailAccount
      ]
    },
    handler: function(request, h) {
      return verifyAuthToken(request.params.pilotId, request.params.authToken)
        .then(user => {
          return setAuthCookie(request, user.id, user.password);
        })
        .then(() => {
          return h.view('app'); // app.jsx in ./views
        })
        .catch(() => {
          return h.redirect('/invalid-verification-link');
        });
    }
  });

  server.route({
    method: 'POST',
    path: '/api/resend-auth-token',
    options: {
      auth: 'session',
      pre: [
        rateLimits.resendAuthTokenUser,
        rateLimits.authMailIp,
        checkCsrfToken
      ]
    },
    handler: resendAuthTokenHandler
  });

  server.route({
    method: 'POST',
    path: '/api/one-time-login',
    options: {
      pre: [
        rateLimits.authMailIp,
        rateLimits.authMailCooldown
      ]
    },
    handler: sendAuthTokenHandler
  });

  server.route({
    method: 'POST',
    path: '/api/initiate-reset-password',
    options: {
      pre: [
        rateLimits.authMailIp,
        rateLimits.authMailCooldown
      ]
    },
    handler: sendAuthTokenHandler
  });

  server.route({
    method: 'POST',
    path: '/api/reset-password',
    options: {
      pre: [
        rateLimits.resetPasswordIp,
        rateLimits.resetPasswordAccount
      ]
    },
    handler: resetPasswordHandler
  });


  // Dev routes
  if (process.env.NODE_ENV === 'development') {
    // Proxy webpack assets requests to webpack-dev-server
    // Note: in development webpack bundles are served from memory, not filesystem
    server.route({
      method: 'GET',
      path: config.publicPaths.build + '{path*}', // this includes HMR patches, not just webpack bundle files
      handler: {
        proxy: {
          host: config.server.host,
          port: config.webpack.port,
          passThrough: true
        }
      }
    });

    // Note: We also make requests to Webpack Dev Server EventSource endpoint (typically /__webpack_hmr).
    // We don't need to proxy these requests because we configured webpack-hot-middleware
    // to request them directly from a webpack dev server URL in webpack-config.js

    // Enable a separate dev sandbox
    server.route({
      method: 'GET',
      path: '/sandbox',
      handler: {
        view: 'sandbox' // sandbox.jsx in ./views
      }
    });
  }


  if (options.initMedia !== false) {
    await initMediaStorages();
  }

  return server;
}


async function start() {
  const server = await createServer();
  await server.start();
  console.log('Hapi server is running on %s', server.info.uri);
}


if (require.main === module) {
  process.on('unhandledRejection', err => {
    console.error(err);

    const failureExitCode = 1;
    process.exit(failureExitCode);
  });

  start();
}


module.exports = {
  createServer,
  start
};
