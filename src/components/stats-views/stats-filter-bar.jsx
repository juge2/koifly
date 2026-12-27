import React from 'react';
import { arrayOf, func, object, string } from 'prop-types';
import ColumnFilter from '../common/column-filter';
import { formatFilterValue } from '../common/filter-summary';
import { isActiveStatsFilter } from '../../utils/stats-filters';
import uiStateService from '../../services/ui-state-service';

require('./stats-filter-bar.less');


export const STATS_FILTER_COLUMNS = [
  {
    key: 'siteName',
    label: 'Site',
    filter: { type: 'select' }
  },
  {
    key: 'pilotName',
    label: 'Pilot',
    filter: { type: 'select' }
  },
  {
    key: 'gliderName',
    label: 'Glider',
    filter: { type: 'select' }
  },
  {
    key: 'formattedDate',
    label: 'Time range',
    sortingKey: 'dateNum',
    filter: { type: 'range', format: 'date' }
  }
];


export default class StatsFilterBar extends React.Component {
  constructor(props) {
    super(props);

    const collapsedSetting = props.uiStateKey || 'statsFilterCollapsed';
    const collapsed = Boolean(uiStateService.getSetting(collapsedSetting, false));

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
      const collapsedSetting = this.props.uiStateKey || 'statsFilterCollapsed';
      uiStateService.setSetting(collapsedSetting, collapsed);
      return { collapsed, editingKey: null };
    });
  }

  handleChange(columnKey, filterValue) {
    this.props.onChange(columnKey, filterValue);
    if (!isActiveStatsFilter(filterValue)) {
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
    STATS_FILTER_COLUMNS.forEach(column => {
      if (isActiveStatsFilter((this.props.filters || {})[column.key])) {
        this.props.onChange(column.key, 'All');
      }
    });
    this.closeEditor();
  }

  closeEditor() {
    this.setState({ editingKey: null });
  }

  getActiveCount() {
    const filters = this.props.filters || {};
    return STATS_FILTER_COLUMNS.filter(column => isActiveStatsFilter(filters[column.key])).length;
  }

  renderChip(column) {
    const value = (this.props.filters || {})[column.key];
    const active = isActiveStatsFilter(value);
    const editing = this.state.editingKey === column.key;

    let className = 'filter-chip stats-filter-chip';
    if (!active) {
      className += ' x-inactive';
    }
    if (editing) {
      className += ' x-editing';
    }

    return (
      <span key={column.key} className={className}>
        <button
          type='button'
          className='filter-chip-main'
          onClick={() => this.handleChipClick(column.key)}
          aria-expanded={editing}
          title={`Edit ${column.label} filter`}
        >
          <span className='filter-chip-label'>{column.label}</span>
          <span className='filter-chip-value'>
            {active ? formatFilterValue(column, value) : 'All'}
          </span>
        </button>
        {active && (
          <button
            type='button'
            className='filter-chip-remove'
            onClick={e => this.handleRemove(column.key, e)}
            aria-label={`Remove ${column.label} filter`}
            title={`Remove ${column.label} filter`}
          >
            ×
          </button>
        )}
      </span>
    );
  }

  renderEditor() {
    const column = STATS_FILTER_COLUMNS.find(item => item.key === this.state.editingKey);
    if (!column) {
      return null;
    }

    const value = (this.props.filters || {})[column.key];
    const active = isActiveStatsFilter(value);

    return (
      <div className='filter-editor'>
        <div className='filter-editor-header'>
          <span className='filter-editor-title'>
            {column.label}
            {!active && (
              <span className='filter-editor-hint'>Choose a value to apply this filter</span>
            )}
          </span>
          <span className='filter-editor-actions'>
            {active && (
              <button
                type='button'
                className='filter-editor-remove'
                onClick={e => this.handleRemove(column.key, e)}
              >
                Remove filter
              </button>
            )}
            <button
              type='button'
              className='filter-editor-done'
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
    const activeCount = this.getActiveCount();
    const { collapsed } = this.state;

    return (
      <div className={'filter-summary stats-filter-bar' + (collapsed ? ' x-collapsed' : '')}>
        <div className='filter-summary-header'>
          <button
            type='button'
            className='filter-summary-toggle'
            onClick={this.handleToggleCollapsed}
            aria-expanded={!collapsed}
            title={collapsed ? 'Show filters' : 'Hide filters'}
          >
            <span className='filter-summary-caret'>{collapsed ? '\u25bc' : '\u25b2'}</span>
            <span className='filter-summary-title'>Filters</span>
          </button>
          {activeCount > 0 && (
            <span className='filter-summary-count'>
              {activeCount} active
            </span>
          )}
          <span className='filter-summary-spacer'/>
          {activeCount > 0 && (
            <button
              type='button'
              className='filter-summary-clear'
              onClick={this.handleClearAll}
            >
              Clear all
            </button>
          )}
        </div>

        {!collapsed && (
          <div className='filter-summary-chips stats-filter-bar-chips'>
            {STATS_FILTER_COLUMNS.map(column => this.renderChip(column))}
          </div>
        )}

        {!collapsed && this.renderEditor()}
      </div>
    );
  }
}


StatsFilterBar.defaultProps = {
  filters: {},
  rows: []
};

StatsFilterBar.propTypes = {
  filters: object,
  rows: arrayOf(object),
  currentPilotName: string,
  onChange: func.isRequired,
  uiStateKey: string
};
