import React from 'react';
import { arrayOf, func, number, object, string } from 'prop-types';

require('./flight-note-point-chip.less');


/**
 * Picks the compact stats shown on a note's point chip.
 * @param {Array<{label: string, value: string}>|null} rows
 * @returns {{time: string|null, cells: Array<{label: string, value: string}>}}
 */
export function getPointChipData(rows) {
  if (!rows || !rows.length) {
    return { time: null, cells: [] };
  }

  const timeRow = rows.find(row => row.label === 'Local time') ||
    rows.find(row => row.label === 'Time (UTC)') ||
    rows[0];
  const speedRow = rows.find(row => row.label === 'Speed');
  const liftRow = rows.find(row => row.label === 'Climb / sink');
  const altitudeRow = rows.find(row => row.label === 'GPS altitude') ||
    rows.find(row => row.label === 'Altitude');
  const aglRow = rows.find(row => row.label === 'Height AGL');

  const cells = [];
  if (speedRow) {
    cells.push({ label: 'Speed', value: speedRow.value });
  }
  if (liftRow) {
    cells.push({ label: 'Climb / sink', value: liftRow.value });
  }
  if (altitudeRow) {
    cells.push({ label: altitudeRow.label, value: altitudeRow.value });
  }
  if (aglRow) {
    cells.push({ label: 'Height AGL', value: `AGL ${aglRow.value}` });
  }

  return { time: timeRow ? timeRow.value : null, cells };
}


export default class FlightNotePointChip extends React.Component {
  render() {
    const { time, cells } = getPointChipData(this.props.rows);
    const displayTime = time || this.props.fallbackTime;
    const fallbackPoint = this.props.pointIndex !== null && this.props.pointIndex !== undefined
      ? `Point #${this.props.pointIndex + 1}`
      : '';
    const ariaLabel = [
      displayTime || fallbackPoint,
      cells.map(cell => `${cell.label}: ${cell.value}`).join(', ')
    ].filter(Boolean).join(' · ');

    const content = (
      <React.Fragment>
        {(displayTime || fallbackPoint) && (
          <span className='flight-note-point-chip-time'>{displayTime || fallbackPoint}</span>
        )}
        {cells.map(cell => (
          <span
            className='flight-note-point-chip-stat'
            key={cell.label}
            title={cell.label}
          >
            {cell.value}
          </span>
        ))}
      </React.Fragment>
    );

    if (this.props.onClick) {
      return (
        <button
          type='button'
          className='flight-note-point-chip x-interactive'
          title='Jump to this point on the map'
          aria-label={ariaLabel}
          onClick={this.props.onClick}
        >
          {content}
        </button>
      );
    }

    return (
      <div className='flight-note-point-chip' aria-label={ariaLabel}>
        {content}
      </div>
    );
  }
}


FlightNotePointChip.defaultProps = {
  fallbackTime: null,
  onClick: null,
  pointIndex: null,
  rows: null
};

FlightNotePointChip.propTypes = {
  fallbackTime: string,
  onClick: func,
  pointIndex: number,
  rows: arrayOf(object)
};
