import React from 'react';
import { oneOf, string } from 'prop-types';
import dataService from '../../services/data-service';

require('./metric-icon.less');


const ICON_SOURCES = {
  date: '/static/icons/metrics/date.svg',
  site: '/static/icons/metrics/site.svg',
  airtime: '/static/icons/metrics/airtime.svg',
  groundDistance: '/static/icons/metrics/ground-distance.svg',
  xcDistance: '/static/icons/metrics/xc-distance.svg',
  xcCategory: '/static/icons/metrics/xc-category.svg',
  xcScore: '/static/icons/metrics/xc-score.svg',
  xcProfile: '/static/icons/metrics/xc-profile.svg',
  xcClosure: '/static/icons/metrics/xc-closure.svg',
  groundSpeed: '/static/icons/metrics/ground-speed.svg',
  aboveLaunch: '/static/icons/metrics/above-launch.svg',
  altitudeGain: '/static/icons/metrics/altitude-gain.svg',
  towClimb: '/static/icons/metrics/tow-climb.svg',
  towTime: '/static/icons/metrics/tow-time.svg',
  totalCircles: '/static/icons/metrics/total-circles.svg',
  leftRightCircles: '/static/icons/metrics/left-right-circles.svg',
  flatCircle: '/static/icons/metrics/flat-circle.svg',
  thermalCircle: '/static/icons/metrics/thermal-circle.svg',
  downCircle: '/static/icons/metrics/down-circle.svg',
  spiralCircle: '/static/icons/metrics/spiral-circle.svg',
  thermalEvents: '/static/icons/metrics/thermal-events.svg',
  avgThermalGain: '/static/icons/metrics/avg-thermal-gain.svg',
  maxThermalGain: '/static/icons/metrics/max-thermal-gain.svg',
  avgThermalClimb: '/static/icons/metrics/avg-thermal-climb.svg',
  maxThermalClimb: '/static/icons/metrics/max-thermal-climb.svg',
  circleDiameter: '/static/icons/metrics/circle-diameter.svg',
  maxThermalSink: '/static/icons/metrics/max-thermal-sink.svg',
  maxSpiralSink: '/static/icons/metrics/max-spiral-sink.svg',
  flightNumber: '/static/icons/log-book.png',
  glider: '/static/icons/glider.png',
  maxAltitude: '/static/icons/mountains.png',
  pilot: '/static/icons/person.png'
};

const TONES = ['general', 'thermal', 'flat', 'down', 'spiral', 'sink', 'mono'];
const SIZES = ['normal', 'small'];


export default function MetricIcon({ name, tone, size }) {
  const source = ICON_SOURCES[name];
  if (!source) {
    return null;
  }

  const pilot = dataService.store && dataService.store.pilot;
  const useMonochrome = !!pilot && pilot.metricIconStyle === 'monochrome';
  const iconTone = useMonochrome ? 'mono' : tone;
  const maskStyle = {
    WebkitMaskImage: `url("${source}")`,
    maskImage: `url("${source}")`
  };

  let className = `flight-metric-icon x-${iconTone}`;
  if (size === 'small') {
    className += ' x-small';
  }

  return <span className={className} style={maskStyle} aria-hidden='true'/>;
}


MetricIcon.defaultProps = {
  tone: 'general',
  size: 'normal'
};

MetricIcon.propTypes = {
  name: string.isRequired,
  tone: oneOf(TONES),
  size: oneOf(SIZES)
};
