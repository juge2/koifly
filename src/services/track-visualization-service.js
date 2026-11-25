import Altitude from '../utils/altitude';
import ColorScale from '../utils/color-scale';
import Distance from '../utils/distance';


// Canonical color stops: ground speed in km/h.
const SPEED_STOPS = [
  { value: 0, color: '#1d4ed8' },
  { value: 15, color: '#38bdf8' },
  { value: 30, color: '#34d399' },
  { value: 45, color: '#facc15' },
  { value: 60, color: '#f97316' },
  { value: 80, color: '#dc2626' }
];

// Canonical color stops: climb/sink rate in m/s.
const LIFT_STOPS = [
  { value: -5, color: '#1d4ed8' },
  { value: -2, color: '#60a5fa' },
  { value: -0.5, color: '#c7d2fe' },
  { value: 0, color: '#f8fafc' },
  { value: 0.5, color: '#fca5a5' },
  { value: 2, color: '#ef4444' },
  { value: 5, color: '#991b1b' }
];

const SPEED_UNITS = {
  kilometers: { label: 'km/h', kmhRatio: 1, decimals: 0 },
  miles: { label: 'mph', kmhRatio: 0.621371, decimals: 0 }
};


const TrackVisualizationService = {
  modes: {
    speed: 'speed',
    lift: 'lift'
  },

  /**
   * Ground speed per point in km/h.
   * The first point has no previous point, so its speed is 0.
   * @param {Array<{lat: number, lng: number, airtimeInSeconds: number}>} flightPoints
   * @returns {number[]}
   */
  getSpeedValues(flightPoints) {
    return flightPoints.map((point, index) => {
      if (index === 0) {
        return 0;
      }
      const previous = flightPoints[index - 1];
      const timeDiff = point.airtimeInSeconds - previous.airtimeInSeconds;
      if (timeDiff <= 0) {
        return 0;
      }
      const distance = Distance.getDistance(previous.lat, previous.lng, point.lat, point.lng);
      return (distance / timeDiff) * 3.6;
    });
  },

  /**
   * Climb/sink rate per point in m/s (positive means climbing).
   * The first point has no previous point, so its lift is 0.
   * @param {Array<{altitude: number, airtimeInSeconds: number}>} flightPoints
   * @returns {number[]}
   */
  getLiftValues(flightPoints) {
    return flightPoints.map((point, index) => {
      if (index === 0) {
        return 0;
      }
      const previous = flightPoints[index - 1];
      const timeDiff = point.airtimeInSeconds - previous.airtimeInSeconds;
      if (timeDiff <= 0) {
        return 0;
      }
      return (point.altitude - previous.altitude) / timeDiff;
    });
  },

  /**
   * @param {string} mode - one of this.modes
   * @param {Array} flightPoints
   * @returns {number[]} - values in canonical units (km/h or m/s)
   */
  getValues(mode, flightPoints) {
    return (mode === this.modes.lift)
      ? this.getLiftValues(flightPoints)
      : this.getSpeedValues(flightPoints);
  },

  /**
   * @param {string} mode - one of this.modes
   * @returns {Array<{value: number, color: string}>}
   */
  getColorStops(mode) {
    return (mode === this.modes.lift) ? LIFT_STOPS : SPEED_STOPS;
  },

  /**
   * Centered moving average used to smooth coloring values, so noise in
   * raw point-to-point speed or lift does not produce a patchy track.
   * @param {number[]} values
   * @param {number} [radius]
   * @returns {number[]}
   */
  getSmoothedValues(values, radius = 5) {
    return values.map((value, index) => {
      let sum = 0;
      let count = 0;
      const from = Math.max(0, index - radius);
      const to = Math.min(values.length - 1, index + radius);
      for (let i = from; i <= to; i++) {
        sum += values[i];
        count++;
      }
      return count ? sum / count : value;
    });
  },

  /**
   * Values used for track coloring (smoothed canonical units).
   * @param {string} mode - one of this.modes
   * @param {Array} flightPoints
   * @returns {number[]}
   */
  getColoringValues(mode, flightPoints) {
    return this.getSmoothedValues(this.getValues(mode, flightPoints));
  },

  /**
   * @param {string} mode - one of this.modes
   * @param {Array} flightPoints
   * @returns {string[]} - hex color per point
   */
  getColors(mode, flightPoints) {
    const stops = this.getColorStops(mode);
    return this.getValues(mode, flightPoints)
      .map(value => ColorScale.getColor(stops, value));
  },

  /**
   * Legend data for the given coloring mode and pilot units.
   * @param {string} mode - one of this.modes
   * @param {{altitudeUnit?: string, distanceUnit?: string}} [units]
   * @returns {{title: string, unit: string, minText: string, maxText: string, gradient: string}}
   */
  getLegend(mode, units = {}) {
    const stops = this.getColorStops(mode);
    const firstStop = stops[0];
    const lastStop = stops[stops.length - 1];

    if (mode === this.modes.lift) {
      const velocityUnit = Altitude.velocityUnits[units.altitudeUnit || 'meters'];
      const convert = value => Altitude.getVelocityInGivenUnits(value, velocityUnit);
      const decimals = velocityUnit === 'm/s' ? 1 : 0;

      return {
        title: 'Climb / sink',
        unit: velocityUnit,
        minText: `${convert(firstStop.value).toFixed(decimals)} ${velocityUnit}`,
        maxText: `${convert(lastStop.value).toFixed(decimals)} ${velocityUnit}`,
        gradient: ColorScale.getGradientCss(stops)
      };
    }

    const speedUnit = SPEED_UNITS[units.distanceUnit] || SPEED_UNITS.kilometers;
    const convert = value => value * speedUnit.kmhRatio;

    return {
      title: 'Ground speed',
      unit: speedUnit.label,
      minText: `${convert(firstStop.value).toFixed(speedUnit.decimals)} ${speedUnit.label}`,
      maxText: `${convert(lastStop.value).toFixed(speedUnit.decimals)} ${speedUnit.label}`,
      gradient: ColorScale.getGradientCss(stops)
    };
  }
};


export default TrackVisualizationService;
