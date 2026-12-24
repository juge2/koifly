'use strict';
/* eslint-disable no-console */

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const config = require('../config/variables');


const COMPRESSIBLE_FILE = /\.(js|css|json|html|svg|txt|xml|wasm|geojson)$/i;
const CESIUM_VERSION = require('cesium/package.json').version;


function compressFile(filePath) {
  const gzipPath = `${filePath}.gz`;
  try {
    const sourceStat = fs.statSync(filePath);
    const existingStat = fs.existsSync(gzipPath) ? fs.statSync(gzipPath) : null;
    if (existingStat && existingStat.mtimeMs >= sourceStat.mtimeMs) {
      return false;
    }
    const contents = fs.readFileSync(filePath);
    const compressed = zlib.gzipSync(contents, { level: 9 });
    fs.writeFileSync(gzipPath, compressed);
    return true;
  } catch (error) {
    console.error(`Unable to compress ${filePath}:`, error.message);
    return false;
  }
}


function compressDirectory(directory) {
  if (!fs.existsSync(directory)) {
    return 0;
  }

  let compressedCount = 0;
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  entries.forEach(entry => {
    if (entry.name.endsWith('.gz')) {
      return;
    }
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      compressedCount += compressDirectory(entryPath);
      return;
    }
    if (entry.isFile() && COMPRESSIBLE_FILE.test(entry.name)) {
      if (compressFile(entryPath)) {
        compressedCount++;
      }
    }
  });
  return compressedCount;
}


const directories = [
  config.paths.build,
  path.join(config.paths.assets, 'cesium', CESIUM_VERSION)
];

let total = 0;
directories.forEach(directory => {
  total += compressDirectory(directory);
});

console.log(`Precompressed ${total} static file(s).`);
