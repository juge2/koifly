import React from 'react';
import { arrayOf, func, object, shape, string } from 'prop-types';
import ColumnFilter from '../common/column-filter';
import { filterBySearch } from '../../utils/search';

require('./flight-list-columns-menu.less');


export default class FlightListColumnsMenu extends React.Component {
  constructor() {
    super();
    this.state = { open: false, dragIndex: null, overIndex: null, search: '' };
    this.wrapperRef = React.createRef();
    this.handleClickOutside = this.handleClickOutside.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.toggleOpen = this.toggleOpen.bind(this);
    this.handleDragStart = this.handleDragStart.bind(this);
    this.handleDragOver = this.handleDragOver.bind(this);
    this.handleDragLeave = this.handleDragLeave.bind(this);
    this.handleDrop = this.handleDrop.bind(this);
    this.handleDragEnd = this.handleDragEnd.bind(this);
  }

  componentDidMount() {
    document.addEventListener('mousedown', this.handleClickOutside);
    document.addEventListener('touchstart', this.handleClickOutside);
    document.addEventListener('keydown', this.handleKeyDown);
  }

  componentWillUnmount() {
    document.removeEventListener('mousedown', this.handleClickOutside);
    document.removeEventListener('touchstart', this.handleClickOutside);
    document.removeEventListener('keydown', this.handleKeyDown);
  }

  handleClickOutside(e) {
    if (this.state.open && this.wrapperRef.current && !this.wrapperRef.current.contains(e.target)) {
      this.setState({ open: false });
    }
  }

  handleKeyDown(e) {
    if (e.key === 'Escape' && this.state.open) {
      this.setState({ open: false });
    }
  }

  handleDragStart(e, visibleIndex) {
    this.dragIndex = visibleIndex;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      // Firefox needs data to be set for dragging to start.
      e.dataTransfer.setData('text/plain', String(visibleIndex));
    }
    this.setState({ dragIndex: visibleIndex, overIndex: null });
  }

  handleDragOver(e, visibleIndex) {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    if (this.state.overIndex !== visibleIndex) {
      this.setState({ overIndex: visibleIndex });
    }
  }

  handleDragLeave(e) {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      this.setState({ overIndex: null });
    }
  }

  handleDrop(e, visibleIndex) {
    e.preventDefault();
    const from = this.dragIndex;
    this.dragIndex = null;
    this.setState({ dragIndex: null, overIndex: null });

    if (from === null || from === undefined || from === visibleIndex) {
      return;
    }

    // Only visible columns can be dragged. Reorder them among their existing
    // table slots so hidden columns keep their place and relative order.
    const visibleKeys = this.props.columns
      .filter(column => this.isVisible(column.key))
      .map(column => column.key);
    const movedKey = visibleKeys.splice(from, 1)[0];
    visibleKeys.splice(visibleIndex, 0, movedKey);

    let nextVisibleIndex = 0;
    const columnKeys = this.props.columns.map(column => {
      if (!this.isVisible(column.key)) {
        return column.key;
      }
      const key = visibleKeys[nextVisibleIndex];
      nextVisibleIndex += 1;
      return key;
    });
    this.props.onReorder(columnKeys);
  }

  handleDragEnd() {
    this.dragIndex = null;
    this.setState({ dragIndex: null, overIndex: null });
  }

  toggleOpen(e) {
    e.stopPropagation();
    this.setState(prev => ({ open: !prev.open, search: '' }));
  }

  isVisible(columnKey) {
    return (this.props.hiddenColumns || []).indexOf(columnKey) === -1;
  }

  isFilterActive(columnKey) {
    const value = (this.props.columnFilters || {})[columnKey];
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

  toggleColumn(columnKey) {
    const hiddenColumns = this.props.hiddenColumns || [];

    if (this.isVisible(columnKey)) {
      // Keep at least one column visible so the table never becomes empty.
      if (this.props.columns.length - hiddenColumns.length <= 1) {
        return;
      }
      this.props.onChange(hiddenColumns.concat(columnKey));
    } else {
      this.props.onChange(hiddenColumns.filter(key => key !== columnKey));
    }
  }

  renderHeader(label, className) {
    return (
      <div className={`flight-list-columns-header ${className}`}>
        {label}
      </div>
    );
  }

  renderOption(column, options = {}) {
    const { visible = false, visibleIndex = null, grouped = false } = options;
    const { columns } = this.props;
    const isVisible = this.isVisible(column.key);
    const isDragging = visible && this.state.dragIndex === visibleIndex;
    const isDropTarget = visible && this.state.overIndex === visibleIndex && this.state.dragIndex !== visibleIndex;

    const optionClassName = [
      'flight-list-columns-option',
      grouped ? 'flight-list-columns-option-grouped' : '',
      isDragging ? 'x-dragging' : '',
      isDropTarget ? 'x-drop-target' : ''
    ].filter(Boolean).join(' ');

    const dragProps = visible ? {
      onDragOver: e => this.handleDragOver(e, visibleIndex),
      onDragLeave: this.handleDragLeave,
      onDrop: e => this.handleDrop(e, visibleIndex)
    } : {};

    return (
      <div key={column.key} className={optionClassName} {...dragProps}>
        {visible && (
          <span
            className='flight-list-columns-handle'
            draggable='true'
            title='Drag to reorder column'
            onDragStart={e => this.handleDragStart(e, visibleIndex)}
            onDragEnd={this.handleDragEnd}
          >
            &#8801;
          </span>
        )}
        <label className='flight-list-columns-toggle'>
          <input
            type='checkbox'
            checked={isVisible}
            disabled={isVisible && columns.length - (this.props.hiddenColumns || []).length <= 1}
            onChange={() => this.toggleColumn(column.key)}
          />
          <span className='flight-list-columns-label'>{column.label}</span>
          {!isVisible && this.isFilterActive(column.key) && (
            <span
              className='flight-list-columns-filter-dot'
              title='A filter is still applied to this hidden column'
            >
              •
            </span>
          )}
        </label>
        <ColumnFilter
          column={column}
          rows={this.props.rows}
          value={(this.props.columnFilters || {})[column.key]}
          onChange={this.props.onFilterChange}
          currentPilotName={this.props.currentPilotName}
        />
      </div>
    );
  }

  render() {
    const { columns, groups = [] } = this.props;
    const matchingColumns = filterBySearch(columns, this.state.search, column => column.label);
    const visibleOrder = columns.filter(column => this.isVisible(column.key));
    const visibleEntries = matchingColumns
      .filter(column => this.isVisible(column.key))
      .map(column => ({
        column,
        visibleIndex: visibleOrder.findIndex(ordered => ordered.key === column.key)
      }));
    const hiddenColumns = matchingColumns.filter(column => !this.isVisible(column.key));
    const groupKeys = groups.map(group => group.key);
    const groupedSections = groups
      .map(group => ({
        group,
        columns: hiddenColumns.filter(column => column.group === group.key)
      }))
      .filter(section => section.columns.length > 0);
    const uncategorizedColumns = hiddenColumns
      .filter(column => !column.group || groupKeys.indexOf(column.group) === -1);

    return (
      <span className='flight-list-columns' ref={this.wrapperRef}>
        <button
          type='button'
          className='flight-list-columns-button'
          aria-haspopup='true'
          aria-expanded={this.state.open}
          onClick={this.toggleOpen}
        >
          Columns
          <span className='flight-list-columns-caret'>{this.state.open ? '\u25b2' : '\u25bc'}</span>
        </button>
        {this.state.open && (
          <div className='flight-list-columns-dropdown' onClick={e => e.stopPropagation()}>
            <div className='flight-list-columns-search'>
              <input
                type='search'
                value={this.state.search}
                placeholder='Search columns…'
                aria-label='Search columns'
                autoFocus={true}
                onChange={e => this.setState({ search: e.target.value })}
              />
            </div>
            {matchingColumns.length === 0 && (
              <div className='flight-list-columns-no-results'>No matching columns</div>
            )}
            {visibleEntries.length > 0 && (
              <React.Fragment>
                {this.renderHeader('Visible', 'flight-list-columns-visible-header')}
                {visibleEntries.map(entry => this.renderOption(entry.column, {
                  visible: true,
                  visibleIndex: entry.visibleIndex
                }))}
              </React.Fragment>
            )}
            {groupedSections.map(section => (
              <React.Fragment key={section.group.key}>
                {this.renderHeader(section.group.label, 'flight-list-columns-group-header')}
                {section.columns.map(column => this.renderOption(column, { grouped: true }))}
              </React.Fragment>
            ))}
            {uncategorizedColumns.map(column => this.renderOption(column))}
          </div>
        )}
      </span>
    );
  }
}


FlightListColumnsMenu.propTypes = {
  columns: arrayOf(shape({
    key: string.isRequired,
    label: string.isRequired,
    group: string
  })).isRequired,
  groups: arrayOf(shape({
    key: string.isRequired,
    label: string.isRequired
  })),
  hiddenColumns: arrayOf(string),
  columnFilters: object,
  rows: arrayOf(object),
  currentPilotName: string,
  onChange: func.isRequired,
  onReorder: func.isRequired,
  onFilterChange: func
};

FlightListColumnsMenu.defaultProps = {
  groups: [],
  rows: [],
  onFilterChange: () => {}
};
