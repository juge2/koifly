import React from 'react';
import { arrayOf, func, object, shape, string } from 'prop-types';

require('./flight-list-columns-menu.less');


export default class FlightListColumnsMenu extends React.Component {
  constructor() {
    super();
    this.state = { open: false, dragIndex: null, overIndex: null };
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

  handleDragStart(e, index) {
    this.dragIndex = index;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      // Firefox needs data to be set for dragging to start.
      e.dataTransfer.setData('text/plain', String(index));
    }
    this.setState({ dragIndex: index, overIndex: null });
  }

  handleDragOver(e, index) {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    if (this.state.overIndex !== index) {
      this.setState({ overIndex: index });
    }
  }

  handleDragLeave(e) {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      this.setState({ overIndex: null });
    }
  }

  handleDrop(e, index) {
    e.preventDefault();
    const from = this.dragIndex;
    this.dragIndex = null;
    this.setState({ dragIndex: null, overIndex: null });

    if (from === null || from === undefined || from === index) {
      return;
    }

    const columnKeys = this.props.columns.map(column => column.key);
    const movedKey = columnKeys.splice(from, 1)[0];
    columnKeys.splice(index, 0, movedKey);
    this.props.onReorder(columnKeys);
  }

  handleDragEnd() {
    this.dragIndex = null;
    this.setState({ dragIndex: null, overIndex: null });
  }

  toggleOpen(e) {
    e.stopPropagation();
    this.setState(prev => ({ open: !prev.open }));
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

  render() {
    const { columns } = this.props;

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
            {columns.map((column, index) => (
              <label
                key={column.key}
                className={[
                  'flight-list-columns-option',
                  this.state.dragIndex === index ? 'x-dragging' : '',
                  this.state.overIndex === index && this.state.dragIndex !== index ? 'x-drop-target' : ''
                ].filter(Boolean).join(' ')}
                onDragOver={e => this.handleDragOver(e, index)}
                onDragLeave={this.handleDragLeave}
                onDrop={e => this.handleDrop(e, index)}
              >
                <span
                  className='flight-list-columns-handle'
                  draggable='true'
                  title='Drag to reorder column'
                  onDragStart={e => this.handleDragStart(e, index)}
                  onDragEnd={this.handleDragEnd}
                >
                  &#8801;
                </span>
                <input
                  type='checkbox'
                  checked={this.isVisible(column.key)}
                  disabled={this.isVisible(column.key) && columns.length - (this.props.hiddenColumns || []).length <= 1}
                  onChange={() => this.toggleColumn(column.key)}
                />
                <span>{column.label}</span>
                {!this.isVisible(column.key) && this.isFilterActive(column.key) && (
                  <span
                    className='flight-list-columns-filter-dot'
                    title='A filter is still applied to this hidden column'
                  >
                    •
                  </span>
                )}
              </label>
            ))}
          </div>
        )}
      </span>
    );
  }
}


FlightListColumnsMenu.propTypes = {
  columns: arrayOf(shape({
    key: string.isRequired,
    label: string.isRequired
  })).isRequired,
  hiddenColumns: arrayOf(string),
  columnFilters: object,
  onChange: func.isRequired,
  onReorder: func.isRequired
};
