'use strict';

const fs = require('fs');
const path = require('path');
const FileWriter = require('../tools/file-writer');
const config = require('../config/variables');


const CESIUM_SOURCE = path.join(config.paths.root, 'node_modules/cesium/Build/Cesium');
const CESIUM_DESTINATION = path.join(config.paths.assets, 'cesium');


/**
 * Copies self-hosted CesiumJS build files (script, workers, assets, widgets)
 * into the static assets directory so they can be served by the app server.
 * Cesium is loaded lazily in the browser only when a 3D map is opened.
 */
module.exports = function() {
  if (!fs.existsSync(CESIUM_SOURCE)) {
    throw new Error('[make-cesium] Cesium build not found. Run "npm install" first.');
  }

  FileWriter.remove(path.relative(config.paths.root, CESIUM_DESTINATION));
  fs.cpSync(CESIUM_SOURCE, CESIUM_DESTINATION, { recursive: true });
};
