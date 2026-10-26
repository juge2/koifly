import React from 'react';
import { arrayOf, bool, func, number, shape, string } from 'prop-types';

require('./flight-igc-records-table.less');


const ROW_HEIGHT = 36;
const HEADER_HEIGHT = 36;
const OVERSCAN = 8;
const DEFAULT_VIEWPORT_HEIGHT = 420;
const ALTITUDE_DIFF_WARNING = 100;


function formatTime(timeInSeconds) {
  const secondsInDay = 24 * 60 * 60;
  let normalized = Math.round(timeInSeconds) % secondsInDay;
  if (normalized < 0) {
    normalized += secondsInDay;
  }

  const hours = Math.floor(normalized / 3600);
  const minutes = Math.floor((normalized % 3600) / 60);
  const seconds = normalized % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}


function formatDiff(diff) {
  if (diff === null || diff === undefined) {
    return '—';
  }
  return `${diff > 0 ? '+' : ''}${diff}`;
}


export default class FlightIgcRecordsTable extends React.Component {
  constructor() {
    super();
    this.state = {
      scrollTop: 0
    };

    this.scrollContainer = null;
    this.setScrollContainer = this.setScrollContainer.bind(this);
    this.handleScroll = this.handleScroll.bind(this);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.filterKey !== this.props.filterKey) {
      if (this.scrollContainer) {
        this.scrollContainer.scrollTop = 0;
      }
      if (this.state.scrollTop !== 0) {
        this.setState({ scrollTop: 0 });
      }
      return;
    }

    if (prevProps.rows.length !== this.props.rows.length && this.scrollContainer) {
      const maxScroll = Math.max(
        0,
        HEADER_HEIGHT + this.props.rows.length * ROW_HEIGHT - this.scrollContainer.clientHeight
      );
      if (this.scrollContainer.scrollTop > maxScroll) {
        this.scrollContainer.scrollTop = maxScroll;
        this.setState({ scrollTop: maxScroll });
      }
    }
  }

  handleScroll(event) {
    this.setState({ scrollTop: event.target.scrollTop });
  }

  setScrollContainer(element) {
    this.scrollContainer = element;
  }

  getVisibleRange() {
    const rowCount = this.props.rows.length;
    const viewportHeight = this.scrollContainer
      ? this.scrollContainer.clientHeight
      : DEFAULT_VIEWPORT_HEIGHT;
    const start = Math.max(
      0,
      Math.floor(Math.max(0, this.state.scrollTop - HEADER_HEIGHT) / ROW_HEIGHT) - OVERSCAN
    );
    const end = Math.min(
      rowCount,
      start + Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2
    );

    return { start, end };
  }

  renderRow(row, position, selectedIndex, hoveredIndex) {
    let className = 'igc-record-grid igc-record-row';
    if (row.isGlitch) {
      className += ' x-glitch';
    }
    if (row.index === selectedIndex) {
      className += ' x-selected';
    }
    if (row.index === hoveredIndex) {
      className += ' x-hovered';
    }

    const prevDiffClassName = Math.abs(row.previousAltitudeDiff) > ALTITUDE_DIFF_WARNING
      ? 'igc-record-cell x-warning'
      : 'igc-record-cell';
    const nextDiffClassName = Math.abs(row.nextAltitudeDiff) > ALTITUDE_DIFF_WARNING
      ? 'igc-record-cell x-warning'
      : 'igc-record-cell';

    return (
      <div
        key={row.lineIndex}
        className={className}
        style={{ top: position * ROW_HEIGHT }}
        onClick={() => this.props.onSelect(row.index)}
      >
        <div className='igc-record-cell'>{row.index + 1}</div>
        <div className='igc-record-cell'>{formatTime(row.timeInSeconds)}</div>
        <div className='igc-record-cell'>{Math.round(row.altitude)}</div>
        <div className={prevDiffClassName}>{formatDiff(row.previousAltitudeDiff)}</div>
        <div className={nextDiffClassName}>{formatDiff(row.nextAltitudeDiff)}</div>
        <div className='igc-record-cell'>{row.lat.toFixed(6)}</div>
        <div className='igc-record-cell'>{row.lng.toFixed(6)}</div>
        <div className='igc-record-cell igc-record-raw' title={row.raw}>{row.raw}</div>
        <div className='igc-record-cell'>
          <button
            type='button'
            className='igc-record-remove'
            title='Remove point'
            onClick={event => {
              event.stopPropagation();
              this.props.onRemove(row.index);
            }}
          >
            ×
          </button>
        </div>
      </div>
    );
  }

  render() {
    const { rows, selectedIndex, hoveredIndex } = this.props;
    const { start, end } = this.getVisibleRange();
    const visibleRows = rows.slice(start, end);

    return (
      <div className='igc-records-scroll' onScroll={this.handleScroll} ref={this.setScrollContainer}>
        <div className='igc-record-grid igc-records-header'>
          <div>#</div>
          <div>Time</div>
          <div>Alt</div>
          <div>Δ prev</div>
          <div>Δ next</div>
          <div>Lat</div>
          <div>Lng</div>
          <div>Raw B record</div>
          <div/>
        </div>

        <div className='igc-records-body' style={{ height: rows.length * ROW_HEIGHT }}>
          {visibleRows.map((row, index) => {
            return this.renderRow(row, start + index, selectedIndex, hoveredIndex);
          })}
        </div>
      </div>
    );
  }
}


FlightIgcRecordsTable.propTypes = {
  filterKey: string.isRequired,
  hoveredIndex: number,
  onRemove: func.isRequired,
  onSelect: func.isRequired,
  rows: arrayOf(shape({
    altitude: number.isRequired,
    index: number.isRequired,
    isGlitch: bool.isRequired,
    lat: number.isRequired,
    lineIndex: number.isRequired,
    lng: number.isRequired,
    nextAltitudeDiff: number,
    previousAltitudeDiff: number,
    raw: string.isRequired,
    timeInSeconds: number.isRequired
  })).isRequired,
  selectedIndex: number
};
