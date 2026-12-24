'use strict';

const path = require('path');
const FileWriter = require('../tools/file-writer');
const config = require('../config/variables');

// These files are overwritten in place by make.js. Do not remove them first:
// deleting nodemon.json would break a concurrently running dev server.
FileWriter.remove(path.relative(config.paths.root, path.join(config.paths.build, '*')));
FileWriter.remove(path.relative(config.paths.root, path.join(config.paths.assets, 'cesium')));
