import igcService from '../../services/igc-service';


/**
 * Computes flight metrics and altitude bounds from an IGC file. Stored flight
 * altitude fields are always in meters.
 * @param {string} igc – IGC file content.
 * @param {object} [options]
 * @param {string} [options.launchType] – Site launch type, 'winch' or 'foot'.
 * @param {boolean} [options.excludeTowClimb] – Whether to exclude the initial winch tow climb.
 * @return {{
 *   groundDistance: number,
 *   averageGroundSpeed: number|null,
 *   altitudeGain: number,
 *   towClimb: number|null,
 *   altitude: number,
 *   maxAltitude: number,
 *   minAltitude: number
 * }}
 */
export default function getFlightMetrics(igc, { launchType, excludeTowClimb } = {}) {
  const { flightPoints, maxAltitude, minAltitude } = igcService.getIgcTrackDetails(igc, 'meters');
  const circles = igcService.getCircles(flightPoints);
  const metrics = igcService.getFlightMetrics(flightPoints, { launchType, excludeTowClimb, circles });

  return Object.assign(metrics, igcService.getCircleMetrics(flightPoints, { circles }), {
    altitude: maxAltitude,
    maxAltitude,
    minAltitude
  });
}
