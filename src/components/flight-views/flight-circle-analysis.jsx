import React from 'react';
import { func, number, object } from 'prop-types';
import Altitude from '../../utils/altitude';
import MetricIcon from './metric-icon';
import RowContent from '../common/section/row-content';
import SectionRow from '../common/section/section-row';
import SectionTitle from '../common/section/section-title';
import Table from '../common/table';
import Util from '../../utils/util';

require('./flight-circle-analysis.less');


export default class FlightCircleAnalysis extends React.Component {
  formatClock(seconds) {
    const total = Math.max(0, Math.round(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainingSeconds = total % 60;
    const pad = value => (value < 10 ? `0${value}` : value);

    if (hours) {
      return `${hours}:${pad(minutes)}:${pad(remainingSeconds)}`;
    }
    return `${minutes}:${pad(remainingSeconds)}`;
  }

  formatGain(gain) {
    if (gain === null || gain === undefined) {
      return Util.formatText(null);
    }
    return Altitude.formatAltitude(Altitude.getAltitudeInPilotUnits(gain));
  }

  formatClimbRate(climbRate) {
    if (climbRate === null || climbRate === undefined) {
      return Util.formatText(null);
    }
    const unit = Altitude.getUserVelocityUnit();
    const value = parseFloat(climbRate) * Altitude.velocityConverter[unit];
    return `${value.toFixed(1)} ${unit}`;
  }

  formatSinkRate(sinkRate) {
    if (sinkRate === null || sinkRate === undefined) {
      return Util.formatText(null);
    }
    const unit = Altitude.getUserVelocityUnit();
    const value = Math.abs(parseFloat(sinkRate)) * Altitude.velocityConverter[unit];
    return `${value.toFixed(1)} ${unit}`;
  }

  formatPercentage(count) {
    const total = this.props.analysis.summary.circleCount;
    if (!total) {
      return null;
    }
    return Math.round((count / total) * 100);
  }

  formatCountWithPercentage(count) {
    const percentage = this.formatPercentage(count);
    return percentage === null ? `${count}` : `${count} (${percentage}%)`;
  }

  formatDiameter() {
    const { summary } = this.props.analysis;

    if (summary.averageCircleDiameter === null || summary.averageCircleDiameter === undefined) {
      return Util.formatText(null);
    }

    const unit = Altitude.getUserAltitudeUnit();
    const format = value => Altitude.getAltitudeInPilotUnits(value);
    const minimum = summary.minCircleDiameter;
    const maximum = summary.maxCircleDiameter;

    if (minimum === null || minimum === undefined || maximum === null || maximum === undefined) {
      return `${format(summary.averageCircleDiameter)} ${unit}`;
    }

    return `${format(summary.averageCircleDiameter)} ${unit} ` +
      `(${format(minimum)}–${format(maximum)} ${unit})`;
  }

  buildSummary() {
    const { summary, thermals } = this.props.analysis;
    const climbRates = thermals
      .map(thermal => thermal.climbRate)
      .filter(climbRate => climbRate !== null && climbRate !== undefined);
    const averageClimbRate = climbRates.length
      ? climbRates.reduce((sum, climbRate) => sum + climbRate, 0) / climbRates.length
      : null;

    return (
      <div className='flight-metrics'>
        {this.renderRow(
          <RowContent
            icon={<MetricIcon name='totalCircles'/>}
            label='Total circles:'
            value={summary.circleCount}
          />,
          <RowContent
            icon={<MetricIcon name='leftRightCircles'/>}
            label='Left / right:'
            value={`${this.formatCountWithPercentage(summary.leftCircleCount)} / ` +
              this.formatCountWithPercentage(summary.rightCircleCount)}
          />,
          'circle-count'
        )}
        {this.renderRow(
          <RowContent
            icon={<MetricIcon name='flatCircle' tone='flat'/>}
            label='Flat circles:'
            value={this.formatCountWithPercentage(summary.flatCircleCount)}
          />,
          <RowContent
            icon={<MetricIcon name='thermalCircle' tone='thermal'/>}
            label='Thermal circles:'
            value={this.formatCountWithPercentage(summary.thermalCircleCount)}
          />,
          'flat-thermal'
        )}
        {this.renderRow(
          <RowContent
            icon={<MetricIcon name='downCircle' tone='down'/>}
            label='Down circles:'
            value={this.formatCountWithPercentage(summary.downCircleCount)}
          />,
          <RowContent
            icon={<MetricIcon name='spiralCircle' tone='spiral'/>}
            label='Spiral circles:'
            value={this.formatCountWithPercentage(summary.spiralCircleCount)}
          />,
          'down-spiral'
        )}
        {this.renderRow(
          <RowContent
            icon={<MetricIcon name='thermalEvents' tone='thermal'/>}
            label='Thermal events:'
            value={summary.thermalEventCount}
          />,
          <RowContent
            icon={<MetricIcon name='avgThermalGain' tone='thermal'/>}
            label='Avg thermal gain:'
            value={this.formatGain(summary.thermalGainAvg)}
          />,
          'thermal-events'
        )}
        {this.renderRow(
          <RowContent
            icon={<MetricIcon name='maxThermalGain' tone='thermal'/>}
            label='Max thermal gain:'
            value={this.formatGain(summary.thermalGainMax)}
          />,
          <RowContent
            icon={<MetricIcon name='avgThermalClimb' tone='thermal'/>}
            label='Avg thermal climb:'
            value={this.formatClimbRate(averageClimbRate)}
          />,
          'thermal-gain'
        )}
        {this.renderRow(
          <RowContent
            icon={<MetricIcon name='circleDiameter'/>}
            label='Circle diameter:'
            value={this.formatDiameter()}
          />,
          <RowContent
            icon={<MetricIcon name='maxThermalClimb' tone='thermal'/>}
            label='Max thermal climb:'
            value={this.formatClimbRate(summary.maxThermalClimb)}
          />,
          'circle-diameter-thermal-climb'
        )}
        {this.renderRow(
          <RowContent
            icon={<MetricIcon name='maxThermalSink' tone='sink'/>}
            label='Max thermal sink:'
            value={this.formatSinkRate(summary.maxThermalSink)}
          />,
          <RowContent
            icon={<MetricIcon name='maxSpiralSink' tone='sink'/>}
            label='Max spiral sink:'
            value={this.formatSinkRate(summary.maxSpiralSink)}
          />,
          'thermal-sink-spiral-sink'
        )}
      </div>
    );
  }

  getThermalEventColumns() {
    return [
      {
        key: 'number',
        label: '#',
        defaultSortingDirection: true,
        sortingKey: 'index'
      },
      {
        key: 'start',
        label: 'Start',
        defaultSortingDirection: true,
        sortingKey: 'startTime',
        icon: <MetricIcon name='airtime' size='small'/>
      },
      {
        key: 'circles',
        label: 'Circles',
        defaultSortingDirection: false,
        sortingKey: 'circleCount',
        icon: <MetricIcon name='totalCircles' size='small'/>
      },
      {
        key: 'duration',
        label: 'Duration',
        defaultSortingDirection: false,
        sortingKey: 'durationSeconds',
        icon: <MetricIcon name='airtime' size='small'/>
      },
      {
        key: 'gain',
        label: 'Gain',
        defaultSortingDirection: false,
        sortingKey: 'gainMeters',
        icon: <MetricIcon name='maxThermalGain' tone='thermal' size='small'/>
      },
      {
        key: 'avgClimb',
        label: 'Avg climb',
        defaultSortingDirection: false,
        sortingKey: 'climbRate',
        icon: <MetricIcon name='avgThermalClimb' tone='thermal' size='small'/>
      },
      {
        key: 'maxClimb',
        label: 'Max climb',
        defaultSortingDirection: false,
        sortingKey: 'maxClimbMeters',
        icon: <MetricIcon name='maxThermalClimb' tone='thermal' size='small'/>
      },
      {
        key: 'maxSink',
        label: 'Max sink',
        defaultSortingDirection: false,
        sortingKey: 'absSink',
        icon: <MetricIcon name='maxThermalSink' tone='sink' size='small'/>
      }
    ];
  }

  getThermalEventRows() {
    return this.props.analysis.thermals.map((thermal, index) => ({
      id: index,
      index: index + 1,
      number: `#${index + 1}`,
      start: this.formatClock(thermal.startTime),
      startTime: thermal.startTime,
      circles: thermal.circleCount,
      circleCount: thermal.circleCount,
      duration: this.formatClock(thermal.duration),
      durationSeconds: thermal.duration,
      gain: this.formatGain(thermal.gain),
      gainMeters: thermal.gain,
      avgClimb: this.formatClimbRate(thermal.climbRate),
      climbRate: thermal.climbRate,
      maxClimb: this.formatClimbRate(thermal.maxClimb),
      maxClimbMeters: thermal.maxClimb,
      maxSink: this.formatSinkRate(thermal.maxSink),
      absSink: thermal.maxSink === null || thermal.maxSink === undefined
        ? null
        : Math.abs(thermal.maxSink)
    }));
  }

  renderRow(leftContent, rightContent, key) {
    return (
      <div className='flight-metrics-row' key={key}>
        <SectionRow>{leftContent}</SectionRow>
        <SectionRow>{rightContent}</SectionRow>
      </div>
    );
  }

  renderThermalEvents() {
    const { thermals } = this.props.analysis;

    if (!thermals.length) {
      return (
        <div className='flight-thermal-events-empty'>
          No thermal events detected.
        </div>
      );
    }

    return (
      <div className='flight-thermal-events-table-wrapper'>
        <Table
          columns={this.getThermalEventColumns()}
          rows={this.getThermalEventRows()}
          initialSortingField='startTime'
          selectedRowId={this.props.selectedThermalIndex}
          onRowClick={this.props.onSelectThermal}
        />
      </div>
    );
  }

  render() {
    const { analysis } = this.props;

    if (!analysis || !analysis.summary.circleCount) {
      return null;
    }

    return (
      <div className='flight-circle-analysis'>
        <SectionTitle isSubtitle={true}>Circles and thermals</SectionTitle>
        {this.buildSummary()}
        <div className='flight-thermal-events'>
          <div className='flight-thermal-events-title'>Thermal events</div>
          {this.renderThermalEvents()}
        </div>
      </div>
    );
  }
}


FlightCircleAnalysis.propTypes = {
  analysis: object,
  onSelectThermal: func.isRequired,
  selectedThermalIndex: number
};
