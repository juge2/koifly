# Flight Logging App for Freeflight Pilots

This app is designed for hang gliding and paragliding pilots who want to keep records of their flights.

#### [koifly.com](https://www.koifly.com) - Live app


## Features

* Keep a log of your flights
* Store information about your flying spots (sites) and gliders
* See your flights and sites on the map
* Replay flights in 3D with speed or climb/sink coloring (CesiumJS, optional)
* Analyze your progress with app statistics
* Access from anywhere, on any device


## Coming Soon

* Flight tagging and advanced search
* More fields, more statistics
* Data export
* Offline app


## Tech Stack

* Node, Hapi, Webpack, Babel, React, React Router
* test setup: Testing Library, Mocha, Chai, Sinon, jsDOM

#### Hosting your own Koifly

* Use Node.js 24 (see `.nvmrc`).
* `git clone` this project
* `npm install` to download dependencies
* `cp -i src/secrets-sample.js src/secrets.js`, then add your database credentials and other app setting to this file.
  The `media` section configures flight photo/video uploads: writable local storage `storages` (one or more
  paths, each with a stable `id`), optional `defaultQuota` and per-pilot `pilotQuota` overrides (e.g. `'2GB'`,
  `'500MB'`), `maxFileSize`, and allowed MIME types. External media links do not count against quota.
  If a reverse proxy (e.g. nginx) is used, raise `client_max_body_size` to at least `maxFileSize`.
  For HTTPS production, set `secureCookies: true` so auth/CSRF cookies are marked Secure and HSTS is sent.
  If TLS is terminated by a reverse proxy, also set `trustedProxies` to the proxy IP(s)/CIDR(s) (for local nginx
  `['127.0.0.1', '::1']`) so the app reads the visitor IP from `X-Forwarded-For` only when it comes from that proxy.
  Leave `secureCookies: false` and `trustedProxies: []` for plain HTTP development.
* `cp -i src/frontend-assets-sample.js src/frontend-assets.js`, then add your server side API keys and other configuration.
  Set the optional `cesiumIonToken` there to use Cesium ion satellite imagery and World Terrain in the 3D flight replay.
  Without a token the 3D view uses free Esri topo/satellite imagery and Terrarium terrain tiles;
  set `cesiumTerrainUrl: null` to keep a flat globe instead.
  The 3D replay also has a Topo/Satellite style switch, fullscreen mode and a separate replay window.
  Terrain elevation profiles and height above ground are looked up with the public OpenTopoData API by default.
  Set `elevationProvider: 'google'` to use the Google Elevation API, or `openTopoDataUrl` to point at your
  own OpenTopoData instance. Profiles are cached per flight in `flights.terrainProfile` and computed when a
  flight is opened for the first time.
* CesiumJS assets are copied automatically from `node_modules/cesium` into `public/static/cesium` by `npm run make` (which runs as part of `npm run dev` and `npm run build`).
* Create MySQL database, then run `npm run db_migrate` to create DB tables (note: this requires all previous steps to be done)

Run in Development Mode:
* `npm run dev` to start Hapi application server
* `npm run webpack` in another terminal session to start webpack dev server
* Keep these terminal sessions open while developing. Hot Module Reloading will pick up your code changes and reload your app.
* You need to restart the webpack process if you make changes to the webpack configuration.

Simple Production Setup:
* `npm install -g forever` globally
* `npm run build` to generate frontend bundles
* `npm run forever_start` to start the application server



## Tools

* `node src/tools/merge-duplicate-sites.js [distance]` — Merge duplicate sites by name.
  Groups sites with the same name, compares coordinates using great-circle distance,
  and merges those within the threshold (default 100m). Sites without matching
  coordinates are suffixed with the pilot's username to avoid name collisions.
  Pass an optional distance in meters: `node src/tools/merge-duplicate-sites.js 500`.


## Author

Anastasia Kaplina

[nkaplina@gmail.com](mailto:nkaplina@gmail.com)


### License

[MIT](https://github.com/kaplona/koifly/blob/master/LICENSE.md)
