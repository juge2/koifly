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


function formatAltitude(altitude) {
  if (altitude === null || altitude === undefined) {
    return '—';
  }
  return Math.round(altitude);
}


export default class FlightIgcRecordsTable extends React.Component {
  constructor() {
    super();
    this.state = {
      scrollTop: 0
    };

    this.scrollContainer = null;
    this.headerCheckbox = null;
    this.setScrollContainer = this.setScrollContainer.bind(this);
    this.setHeaderCheckbox = this.setHeaderCheckbox.bind(this);
    this.handleScroll = this.handleScroll.bind(this);
  }

  componentDidMount() {
    this.updateHeaderCheckbox();
  }

  componentDidUpdate(prevProps) {
    this.updateHeaderCheckbox();

    if (prevProps.filterKey !== this.props.filterKey) {
      if (this.scrollContainer) {
        this.scrollContainer.scrollTop = 0;
      }
      if (this.state.scrollTop !== 0) {
        this.setState({ scrollTop: 0 });
      }
    } else if (prevProps.rows.length !== this.props.rows.length && this.scrollContainer) {
      const maxScroll = Math.max(
        0,
        HEADER_HEIGHT + this.props.rows.length * ROW_HEIGHT - this.scrollContainer.clientHeight
      );
      if (this.scrollContainer.scrollTop > maxScroll) {
        this.scrollContainer.scrollTop = maxScroll;
        this.setState({ scrollTop: maxScroll });
      }
    }

    if (prevProps.selectedIndex !== this.props.selectedIndex) {
      this.scrollSelectedIntoView();
    }
  }

  handleScroll(event) {
    this.setState({ scrollTop: event.target.scrollTop });
  }

  updateHeaderCheckbox() {
    if (!this.headerCheckbox) {
      return;
    }

    const selectedCount = this.props.rows
      .filter(row => this.props.selectedIndexes.includes(row.index))
      .length;
    this.headerCheckbox.indeterminate = selectedCount > 0 && selectedCount < this.props.rows.length;
  }

  scrollSelectedIntoView() {
    if (!this.scrollContainer) {
      return;
    }

    const position = this.props.rows.findIndex(row => row.index === this.props.selectedIndex);
    if (position === -1) {
      return;
    }

    const rowTop = HEADER_HEIGHT + position * ROW_HEIGHT;
    const rowBottom = rowTop + ROW_HEIGHT;
    const viewTop = this.scrollContainer.scrollTop + HEADER_HEIGHT;
    const viewBottom = this.scrollContainer.scrollTop + this.scrollContainer.clientHeight;
    let nextScrollTop = this.scrollContainer.scrollTop;

    if (rowTop < viewTop) {
      nextScrollTop = rowTop - HEADER_HEIGHT;
    } else if (rowBottom > viewBottom) {
      nextScrollTop = rowBottom - this.scrollContainer.clientHeight;
    }

    if (nextScrollTop !== this.scrollContainer.scrollTop) {
      this.scrollContainer.scrollTop = nextScrollTop;
      this.setState({ scrollTop: nextScrollTop });
    }
  }

  setHeaderCheckbox(element) {
    this.headerCheckbox = element;
    this.updateHeaderCheckbox();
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
    const isSelected = this.props.selectedIndexes.includes(row.index);
    let className = 'igc-record-grid igc-record-row';
    if (row.isGlitch) {
      className += ' x-glitch';
    }
    if (isSelected) {
      className += ' x-multi-selected';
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
        onClick={event => this.props.onSelect(row.index, event)}
        onMouseDown={event => {
          if (event.shiftKey) {
            event.preventDefault();
          }
        }}
      >
        <div className='igc-record-cell igc-record-checkbox'>
          <input
            type='checkbox'
            checked={isSelected}
            aria-label={`Select point ${row.index + 1}`}
            onChange={event => {
              if (!event.nativeEvent.shiftKey) {
                this.props.onToggleSelect(row.index);
              }
            }}
            onClick={event => {
              event.stopPropagation();
              if (event.shiftKey) {
                event.preventDefault();
                this.props.onSelect(row.index, event);
              }
            }}
          />
        </div>
        <div className='igc-record-cell'>{row.index + 1}</div>
        <div className='igc-record-cell'>{formatTime(row.timeInSeconds)}</div>
        <div className='igc-record-cell'>{formatAltitude(row.altitude)}</div>
        <div className='igc-record-cell'>{formatAltitude(row.gpsAltitude)}</div>
        <div className='igc-record-cell'>{formatAltitude(row.pressureAltitude)}</div>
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
    const { rows, selectedIndex, selectedIndexes, hoveredIndex } = this.props;
    const { start, end } = this.getVisibleRange();
    const visibleRows = rows.slice(start, end);
    const allSelected = rows.length > 0 && rows.every(row => selectedIndexes.includes(row.index));

    return (
      <div className='igc-records-scroll' onScroll={this.handleScroll} ref={this.setScrollContainer}>
        <div className='igc-record-grid igc-records-header'>
          <div className='igc-record-checkbox'>
            <input
              type='checkbox'
              checked={allSelected}
              ref={this.setHeaderCheckbox}
              aria-label='Select all visible points'
              onChange={() => this.props.onSelectAll(!allSelected)}
            />
          </div>
          <div>#</div>
          <div>Time</div>
          <div>Alt</div>
          <div>GPS alt</div>
          <div>Baro alt</div>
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


FlightIgcRecordsTable.defaultProps = {
  selectedIndexes: []
};


FlightIgcRecordsTable.propTypes = {
  filterKey: string.isRequired,
  hoveredIndex: number,
  onRemove: func.isRequired,
  onSelect: func.isRequired,
  onSelectAll: func.isRequired,
  onToggleSelect: func.isRequired,
  rows: arrayOf(shape({
    altitude: number.isRequired,
    gpsAltitude: number,
    index: number.isRequired,
    isGlitch: bool.isRequired,
    lat: number.isRequired,
    lineIndex: number.isRequired,
    lng: number.isRequired,
    nextAltitudeDiff: number,
    pressureAltitude: number.isRequired,
    previousAltitudeDiff: number,
    raw: string.isRequired,
    timeInSeconds: number.isRequired
  })).isRequired,
  selectedIndex: number,
  selectedIndexes: arrayOf(number)
};
