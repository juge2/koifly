'use strict';

// Worker runs CPU-heavy IGC parsing and XC scoring off the main event loop.
require('@babel/register');

const { parentPort } = require('worker_threads');
const getFlightMetrics = require('../helpers/get-flight-metrics').default;
const xcScoringService = require('../../services/xc-scoring-service').default;


if (parentPort) {
  parentPort.on('message', message => {
    if (!message || !message.id) {
      return;
    }

    const result = {};

    if (message.includeFlightMetrics) {
      try {
        result.metrics = getFlightMetrics(message.igc, {
          altitudeUnit: message.pilotOptions && message.pilotOptions.altitudeUnit,
          launchType: message.launchType,
          excludeTowClimb: message.pilotOptions && message.pilotOptions.excludeTowClimb
        });
      } catch (error) {
        result.metricsError = error && error.message ? error.message : 'Flight metrics failed.';
      }
    }

    try {
      result.xcMetrics = xcScoringService.getMetricsForIgc(message.igc, {
        launchType: message.launchType
      });
    } catch (error) {
      result.xcError = error && error.message ? error.message : 'XC scoring failed.';
    }

    parentPort.postMessage({ id: message.id, result });
  });
}
