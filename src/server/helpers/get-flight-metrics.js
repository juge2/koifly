import igcService from '../../services/igc-service';


/**
 * Computes flight metrics from an IGC file.
 * @param {string} igc – IGC file content.
 * @param {object} options
 * @param {string} options.altitudeUnit – Pilot altitude unit.
 * @param {string} options.launchType – Site launch type, 'winch' or 'foot'.
 * @param {boolean} options.excludeTowClimb – Whether to exclude the initial winch tow climb.
 * @return {{groundDistance: number, averageGroundSpeed: number|null, altitudeGain: number, towClimb: number|null}}
 */
export default function getFlightMetrics(igc, { altitudeUnit, launchType, excludeTowClimb }) {
  const { flightPoints } = igcService.getIgcTrackDetails(igc, altitudeUnit);
  const circles = igcService.getCircles(flightPoints);
  const metrics = igcService.getFlightMetrics(flightPoints, { launchType, excludeTowClimb, circles });

  return Object.assign(metrics, igcService.getCircleMetrics(flightPoints, { circles }));
}
