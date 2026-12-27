import React from 'react';
import { arrayOf, func, object, shape, string } from 'prop-types';
import Altitude from '../../utils/altitude';
import ColumnFilter from '../common/column-filter';
import Distance from '../../utils/distance';
import { formatByteSize } from '../../utils/media';
import { getDateShortcutLabel, isDateShortcutValue } from '../../utils/date-filter-shortcuts';
import Util from '../../utils/util';
import uiStateService from '../../services/ui-state-service';

require('./flight-list-filter-summary.less');


const formatAltitude = value => {
  const formatted = Altitude.formatAltitudeShort(value);
  if (formatted && formatted !== '–') {
    return formatted;
  }
  return `${value} ${Altitude.getUserAltitudeUnitShort()}`;
};

// Range filters work on the raw sorting values (seconds, meters, kilometers),
// so show the same friendly units the table uses for each statistic.
const RANGE_FORMATTERS = {
  airtime: value => Util.formatDuration(value),
  towTime: value => Util.formatDuration(value),
  altitude: formatAltitude,
  maxAltitude: formatAltitude,
  altitudeAboveLaunch: formatAltitude,
  altitudeAboveGround: formatAltitude,
  altitudeGain: formatAltitude,
  towClimb: formatAltitude,
  thermalGainAvg: formatAltitude,
  thermalGainMax: formatAltitude,
  xcDistance: value => Distance.formatDistance(value),
  groundDistance: value => Distance.formatDistance(value),
  averageGroundSpeed: value => Distance.formatSpeed(value),
  mediaSize: value => formatByteSize(value),
  launchAltitude: formatAltitude,
  trueAirtime: value => Util.formatTime(value),
  airtimeSinceInspection: value => Util.formatTime(value),
  inspectionIntervalMonths: value => `${value} months`
};


/**
 * Returns whether a stored filter value actually narrows the list.
 * @param {*} value
 * @returns {boolean}
 */
export function isFilterActive(value) {
  if (!value || value === 'All') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === 'object') {
    return !(value.from === '' && value.to === '');
  }
  if (typeof value === 'string') {
    return value.trim() !== '';
  }
  return true;
}

const dateNumToIso = dateNum => {
  const s = String(dateNum).padStart(8, '0');
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
};

const formatRangeValue = (value, column) => {
  if (column.filter && column.filter.format === 'date') {
    const formatted = Util.formatDate(dateNumToIso(value));
    return formatted || String(value);
  }

  const formatter = RANGE_FORMATTERS[column.sortingKey || column.key];
  if (formatter) {
    const formatted = formatter(value);
    if (formatted) {
      return formatted;
    }
  }

  return String(value);
};

/**
 * Formats the stored filter value for display in a summary chip.
 * @param {object} column
 * @param {*} value
 * @returns {string}
 */
export function formatFilterValue(column, value) {
  const filter = column.filter || {};

  if (filter.type === 'select') {
    const values = Array.isArray(value) ? value : [ value ];
    return values.join(', ');
  }

  if (filter.type === 'text') {
    return String(value).trim();
  }

  if (filter.type === 'range' && value && typeof value === 'object') {
    if (isDateShortcutValue(value)) {
      return getDateShortcutLabel(value.shortcut) || value.shortcut;
    }

    const from = value.from === '' || value.from === undefined
      ? ''
      : formatRangeValue(value.from, column);
    const to = value.to === '' || value.to === undefined
      ? ''
      : formatRangeValue(value.to, column);

    if (from && to) {
      return `${from} – ${to}`;
    }
    if (from) {
      return `≥ ${from}`;
    }
    if (to) {
      return `≤ ${to}`;
    }
  }

  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return String(value);
}


/**
 * Shows every active column filter and lets the pilot edit or remove filters
 * without having to show the corresponding table column first. New filters are
 * added from the filter icons in the Columns menu.
 */
export default class FlightListFilterSummary extends React.Component {
  constructor(props) {
    super(props);

    const collapsedSetting = props.uiStateKey || 'flightListFilterCollapsed';
    const collapsed = Boolean(
      uiStateService.getSetting(collapsedSetting, false)
    );

    this.state = { editingKey: null, collapsed };
    this.handleChipClick = this.handleChipClick.bind(this);
    this.handleChange = this.handleChange.bind(this);
    this.handleRemove = this.handleRemove.bind(this);
    this.handleClearAll = this.handleClearAll.bind(this);
    this.handleToggleCollapsed = this.handleToggleCollapsed.bind(this);
    this.closeEditor = this.closeEditor.bind(this);
  }

  handleChipClick(columnKey) {
    this.setState(prev => ({
      editingKey: prev.editingKey === columnKey ? null : columnKey
    }));
  }

  handleToggleCollapsed() {
    this.setState(prev => {
      const collapsed = !prev.collapsed;
      const collapsedSetting = this.props.uiStateKey || 'flightListFilterCollapsed';
      uiStateService.setSetting(collapsedSetting, collapsed);
      return { collapsed, editingKey: null };
    });
  }

  handleChange(columnKey, filterValue) {
    this.props.onChange(columnKey, filterValue);

    // A filter that was cleared (or widened back to "All") no longer needs an
    // editor, so close it instead of leaving an empty panel open.
    if (!isFilterActive(filterValue)) {
      this.closeEditor();
    }
  }

  handleRemove(columnKey, e) {
    e.stopPropagation();
    this.props.onChange(columnKey, 'All');
    if (this.state.editingKey === columnKey) {
      this.closeEditor();
    }
  }

  handleClearAll() {
    this.getActiveFilters().forEach(column => {
      this.props.onChange(column.key, 'All');
    });
    this.closeEditor();
  }

  closeEditor() {
    this.setState({ editingKey: null });
  }

  getFilterableColumns() {
    return (this.props.columns || []).filter(column => column.filter);
  }

  getActiveFilters() {
    const filters = this.props.columnFilters || {};
    return this.getFilterableColumns().filter(column => isFilterActive(filters[column.key]));
  }

  getColumn(columnKey) {
    return this.getFilterableColumns().find(column => column.key === columnKey) || null;
  }

  renderChip(column) {
    const value = (this.props.columnFilters || {})[column.key];
    const editing = this.state.editingKey === column.key;

    return (
      <span
        key={column.key}
        className={'flight-filter-chip' + (editing ? ' x-editing' : '')}
      >
        <button
          type='button'
          className='flight-filter-chip-main'
          onClick={() => this.handleChipClick(column.key)}
          aria-expanded={editing}
          title={`Edit ${column.label} filter`}
        >
          <span className='flight-filter-chip-label'>{column.label}</span>
          <span className='flight-filter-chip-value'>{formatFilterValue(column, value)}</span>
        </button>
        <button
          type='button'
          className='flight-filter-chip-remove'
          onClick={e => this.handleRemove(column.key, e)}
          aria-label={`Remove ${column.label} filter`}
          title={`Remove ${column.label} filter`}
        >
          ×
        </button>
      </span>
    );
  }

  renderEditor() {
    const column = this.getColumn(this.state.editingKey);
    if (!column) {
      return null;
    }

    const value = (this.props.columnFilters || {})[column.key];
    const active = isFilterActive(value);

    return (
      <div className='flight-filter-editor'>
        <div className='flight-filter-editor-header'>
          <span className='flight-filter-editor-title'>
            {column.label}
            {!active && <span className='flight-filter-editor-hint'>Choose a value to apply this filter</span>}
          </span>
          <span className='flight-filter-editor-actions'>
            {active && (
              <button
                type='button'
                className='flight-filter-editor-remove'
                onClick={e => this.handleRemove(column.key, e)}
              >
                Remove filter
              </button>
            )}
            <button
              type='button'
              className='flight-filter-editor-done'
              onClick={this.closeEditor}
            >
              Done
            </button>
          </span>
        </div>
        <ColumnFilter
          column={column}
          rows={this.props.rows}
          value={value}
          onChange={this.handleChange}
          currentPilotName={this.props.currentPilotName}
          isInline={true}
        />
      </div>
    );
  }

  render() {
    const activeFilters = this.getActiveFilters();
    const { collapsed } = this.state;

    return (
      <div className={'flight-filter-summary' + (collapsed ? ' x-collapsed' : '')}>
        <div className='flight-filter-summary-header'>
          <button
            type='button'
            className='flight-filter-summary-toggle'
            onClick={this.handleToggleCollapsed}
            aria-expanded={!collapsed}
            title={collapsed ? 'Show filters' : 'Hide filters'}
          >
            <span className='flight-filter-summary-caret'>{collapsed ? '\u25bc' : '\u25b2'}</span>
            <span className='flight-filter-summary-title'>Filters</span>
          </button>
          {activeFilters.length > 0 && (
            <span className='flight-filter-summary-count'>
              {activeFilters.length} active
            </span>
          )}
          <span className='flight-filter-summary-spacer'/>
          {activeFilters.length > 0 && (
            <button
              type='button'
              className='flight-filter-summary-clear'
              onClick={this.handleClearAll}
            >
              Clear all
            </button>
          )}
        </div>

        {!collapsed && (
          <div className='flight-filter-summary-chips'>
            {activeFilters.length === 0 ? (
              <span className='flight-filter-summary-empty'>
                No filters applied. Use the filter icon in Columns to add one.
              </span>
            ) : activeFilters.map(column => this.renderChip(column))}
          </div>
        )}

        {!collapsed && this.renderEditor()}
      </div>
    );
  }
}


FlightListFilterSummary.propTypes = {
  columns: arrayOf(shape({
    key: string.isRequired,
    label: string.isRequired,
    filter: object
  })).isRequired,
  columnFilters: object,
  rows: arrayOf(object).isRequired,
  currentPilotName: string,
  onChange: func.isRequired,
  uiStateKey: string
};
