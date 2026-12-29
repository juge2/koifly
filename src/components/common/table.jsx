import React from 'react';
import { arrayOf, bool, element, func, number, object, oneOfType, shape, string } from 'prop-types';
import orderBy from 'lodash.orderby';
import ColumnFilter from './column-filter';
import Util from '../../utils/util';
import uiStateService from '../../services/ui-state-service';
import { normalizeTags } from '../../utils/tags';
import { isDateShortcutValue, resolveDateShortcut } from '../../utils/date-filter-shortcuts';

require('./table.less');


// Applies column filters to a list of rows. Shared by Table and pages that need
// to show how many rows are left after filtering.
export function getFilteredRows(rows, columns, columnFilters) {
  const filters = columnFilters || {};
  let filtered = rows;

  Object.keys(filters).forEach(columnKey => {
    const filterValue = filters[columnKey];
    if (filterValue === undefined || filterValue === null || filterValue === 'All') return;
    if (Array.isArray(filterValue) && filterValue.length === 0) return;
    if (typeof filterValue === 'object' && filterValue.from === '' && filterValue.to === '') return;

    const column = (columns || []).find(c => c.key === columnKey);
    if (!column || !column.filter) return;

    if (column.filter.type === 'select') {
      const dataKey = column.filter.dataKey || column.sortingKey || column.key;
      const selected = Array.isArray(filterValue) ? filterValue : [ filterValue ];
      filtered = filtered.filter(row => selected.includes(String(row[dataKey])));
    } else if (column.filter.type === 'tags') {
      const dataKey = column.filter.dataKey || column.sortingKey || column.key;
      const selected = (Array.isArray(filterValue) ? filterValue : [ filterValue ])
        .map(tag => String(tag).toLowerCase());
      filtered = filtered.filter(row => {
        return normalizeTags(row[dataKey]).some(tag => selected.includes(tag.toLowerCase()));
      });
    } else if (column.filter.type === 'text') {
      const needle = String(filterValue).trim().toLowerCase();
      if (!needle) return;
      const dataKey = column.sortingKey || column.key;
      filtered = filtered.filter(row => {
        const rawValue = row[dataKey];
        if (rawValue === null || rawValue === undefined) return false;
        return String(rawValue).toLowerCase().includes(needle);
      });
    } else if (column.filter.type === 'range') {
      const dataKey = column.sortingKey || column.key;
      let rangeFilterValue = filterValue;
      if (column.filter.format === 'date' && isDateShortcutValue(filterValue)) {
        rangeFilterValue = resolveDateShortcut(filterValue.shortcut);
        if (!rangeFilterValue) return;
      }
      filtered = filtered.filter(row => {
        const rawValue = row[dataKey];
        // An active range filter should only match numeric values in range.
        // Missing values (such as tow metrics on non-tow flights) must not pass.
        if (rawValue === null || rawValue === undefined || rawValue === '') return false;
        const val = Number(rawValue);
        if (isNaN(val)) return false;
        if (rangeFilterValue.from !== '' && rangeFilterValue.from !== undefined &&
          val < Number(rangeFilterValue.from)) return false;
        if (rangeFilterValue.to !== '' && rangeFilterValue.to !== undefined &&
          val > Number(rangeFilterValue.to)) return false;
        return true;
      });
    }
  });

  return filtered;
}


export default class Table extends React.Component {
  constructor(props) {
    super(props);
    let sortingField = this.props.initialSortingField;
    let sortingDirection = this.getDefaultSortingDirection(this.props.initialSortingField);

    if (this.props.uiStateKey) {
      const saved = uiStateService.getSetting(this.props.uiStateKey, null);
      if (saved && saved.field) {
        sortingField = saved.field;
        sortingDirection = saved.direction !== undefined ? saved.direction : sortingDirection;
      }
    } else if (this.props.storageKey) {
      try {
        const saved = JSON.parse(localStorage.getItem(this.props.storageKey));
        if (saved && saved.field) {
          sortingField = saved.field;
          sortingDirection = saved.direction !== undefined ? saved.direction : sortingDirection;
        }
      } catch (e) { /* ignore */ }
    }

    this.state = { sortingField, sortingDirection };

    this.handleSorting = this.handleSorting.bind(this);
    this.handleRowClick = this.handleRowClick.bind(this);
    this.handleColumnFilterChange = this.handleColumnFilterChange.bind(this);

    this.filteredRowsCache = null;
    this.sortingRowsCache = null;
  }

  componentDidUpdate(prevProps) {
    if (prevProps.hiddenColumns === this.props.hiddenColumns) {
      return;
    }

    // If the column the table is sorted by got hidden, fall back to the first
    // visible column so the user can still see why rows are ordered this way.
    const visibleColumns = this.getVisibleColumns();
    const isSortedColumnVisible = visibleColumns.some(column => (column.sortingKey || column.key) === this.state.sortingField);

    if (!isSortedColumnVisible && visibleColumns.length) {
      const sortingField = visibleColumns[0].sortingKey || visibleColumns[0].key;
      const sortingDirection = this.getDefaultSortingDirection(sortingField);

      this.setState({ sortingField, sortingDirection });
      this.saveSorting(sortingField, sortingDirection);
    }
  }

  handleSorting(newSortingField) {
    this.setState(prev => {
      let field;
      let direction;
      if (prev.sortingField === newSortingField) {
        field = prev.sortingField;
        direction = !prev.sortingDirection;
      } else {
        field = newSortingField;
        direction = this.getDefaultSortingDirection(newSortingField);
      }

      this.saveSorting(field, direction);
      return { sortingField: field, sortingDirection: direction };
    });
  }

  handleRowClick(rowId) {
    if (this.props.isBulkMode) {
      const row = (this.props.rows || []).find(item => item.id === rowId);
      if (row && (!this.props.isRowSelectable || this.props.isRowSelectable(row))) {
        this.toggleRowSelection(rowId);
      }
      return;
    }
    if (this.props.onRowClick) {
      this.props.onRowClick(rowId, this.getSortingRows().map(row => row.id));
    }
  }

  handleColumnFilterChange(columnKey, filterValue) {
    if (this.props.onColumnFilterChange) {
      this.props.onColumnFilterChange(columnKey, filterValue);
    }
  }
  getSelectedIds() {
    return Array.isArray(this.props.selectedIds) ? this.props.selectedIds : [];
  }

  toggleRowSelection(rowId) {
    const selected = this.getSelectedIds().slice();
    const index = selected.indexOf(rowId);
    if (index === -1) {
      selected.push(rowId);
    } else {
      selected.splice(index, 1);
    }
    if (this.props.onSelectionChange) {
      this.props.onSelectionChange(selected);
    }
  }

  toggleVisibleSelection(rows) {
    const selectableRows = rows.filter(row => (
      !this.props.isRowSelectable || this.props.isRowSelectable(row)
    ));
    const selected = this.getSelectedIds().slice();
    const allSelected = selectableRows.length > 0 &&
      selectableRows.every(row => selected.indexOf(row.id) !== -1);
    if (allSelected) {
      const removeIds = selectableRows.map(row => row.id);
      if (this.props.onSelectionChange) {
        this.props.onSelectionChange(selected.filter(id => removeIds.indexOf(id) === -1));
      }
      return;
    }
    selectableRows.forEach(row => {
      if (selected.indexOf(row.id) === -1) {
        selected.push(row.id);
      }
    });
    if (this.props.onSelectionChange) {
      this.props.onSelectionChange(selected);
    }
  }

  saveSorting(field, direction) {
    if (this.props.uiStateKey) {
      uiStateService.setSetting(this.props.uiStateKey, { field, direction });
      return;
    }
    if (this.props.storageKey) {
      localStorage.setItem(this.props.storageKey, JSON.stringify({ field, direction }));
    }
  }

  getVisibleColumns() {
    const hiddenColumns = this.props.hiddenColumns || [];
    return this.props.columns.filter(column => hiddenColumns.indexOf(column.key) === -1);
  }

  getDefaultSortingDirection(fieldName) {
    let sortingDirection = true;
    for (let i = 0; i < this.props.columns.length; i++) {
      const column = this.props.columns[i];
      if ((column.sortingKey && column.sortingKey === fieldName) ||
        (!column.sortingKey && column.key === fieldName)
      ) {
        sortingDirection = column.defaultSortingDirection;
        break;
      }
    }
    return sortingDirection;
  }

  getFilteredRows() {
    const rows = this.props.rows || [];
    const columns = this.props.columns || [];
    const filters = this.props.columnFilters || {};
    if (this.filteredRowsCache &&
      this.filteredRowsCache.rows === rows &&
      this.filteredRowsCache.columns === columns &&
      this.filteredRowsCache.filters === filters
    ) {
      return this.filteredRowsCache.result;
    }
    const result = getFilteredRows(rows, columns, filters);
    this.filteredRowsCache = { rows, columns, filters, result };
    return result;
  }

  getSortingRows() {
    const sortingOrder = this.state.sortingDirection ? 'asc' : 'desc';
    const sortingField = this.state.sortingField;
    const filteredRows = this.getFilteredRows();
    if (this.sortingRowsCache &&
      this.sortingRowsCache.filteredRows === filteredRows &&
      this.sortingRowsCache.sortingField === sortingField &&
      this.sortingRowsCache.sortingDirection === this.state.sortingDirection &&
      this.sortingRowsCache.columns === this.props.columns
    ) {
      return this.sortingRowsCache.result;
    }
    const isEmptyValue = value => value === null || value === undefined || value === '';

    // Rows without a value are always placed at the bottom, no matter the
    // sorting direction, so "—" does not jump to the top on descending sorts.
    const rowsWithValues = filteredRows.filter(row => !isEmptyValue(row[sortingField]));
    const rowsWithoutValues = filteredRows.filter(row => isEmptyValue(row[sortingField]));

    const iteratees = [ row => Util.upperCaseString(row[sortingField]) ];
    const orders = [ sortingOrder ];

    const sortingColumn = this.props.columns.find(({ sortingKey }) => sortingKey === sortingField);
    if (sortingColumn && sortingColumn.secondarySortingKey) {
      iteratees.push(row => Util.upperCaseString(row[sortingColumn.secondarySortingKey]));
      orders.push(sortingOrder);
    }

    const result = orderBy(rowsWithValues, iteratees, orders).concat(rowsWithoutValues);
    this.sortingRowsCache = {
      filteredRows,
      sortingField,
      sortingDirection: this.state.sortingDirection,
      columns: this.props.columns,
      result
    };
    return result;
  }

  render() {
    const visibleColumns = this.getVisibleColumns();
    const sortedRows = this.getSortingRows();
    const selectedIds = this.getSelectedIds();
    const bulkMode = Boolean(this.props.isBulkMode);

    const headerNodes = visibleColumns.map(column => {
      let arrow = '\u25bc';
      let arrowClassName = 'arrow';
      if (column.key === this.state.sortingField ||
        column.sortingKey === this.state.sortingField
      ) {
        arrow = this.state.sortingDirection ? '\u25b2' : '\u25bc';
      } else {
        arrowClassName += ' x-hidden';
      }

      return (
        <th
          key={'column-' + column.key}
          onClick={() => this.handleSorting(column.sortingKey || column.key)}
        >
          <span className='th-content'>
            {column.icon && <span className='th-icon'>{column.icon}</span>}
            <span className='th-label'>{column.label}</span>
            <ColumnFilter
              column={column}
              rows={this.props.rows}
              value={(this.props.columnFilters || {})[column.key]}
              onChange={this.handleColumnFilterChange}
              currentPilotName={this.props.currentPilotName}
            />
            <span className={arrowClassName}>{arrow}</span>
          </span>
        </th>
      );
    });

    if (bulkMode) {
      const selectableRows = sortedRows.filter(row => (
        !this.props.isRowSelectable || this.props.isRowSelectable(row)
      ));
      const allSelected = selectableRows.length > 0 &&
        selectableRows.every(row => selectedIds.indexOf(row.id) !== -1);
      headerNodes.unshift(
        <th
          key='column-bulk-select'
          className='bulk-select-cell'
          onClick={event => event.stopPropagation()}
        >
          <span className='th-content'>
            <input
              type='checkbox'
              aria-label='Select all visible rows'
              checked={allSelected}
              disabled={selectableRows.length === 0}
              onChange={() => this.toggleVisibleSelection(sortedRows)}
            />
          </span>
        </th>
      );
    }

    const rowNodes = sortedRows.map(row => {
      const rowToDisplay = [];
      if (bulkMode) {
        const selectable = !this.props.isRowSelectable || this.props.isRowSelectable(row);
        rowToDisplay.push(
          <td
            key={'cell-' + row.id + '-bulk-select'}
            className='bulk-select-cell'
            onClick={event => event.stopPropagation()}
          >
            <input
              type='checkbox'
              aria-label={`Select row ${row.id}`}
              checked={selectedIds.indexOf(row.id) !== -1}
              disabled={!selectable}
              onChange={() => this.toggleRowSelection(row.id)}
            />
          </td>
        );
      }
      for (let i = 0; i < visibleColumns.length; i++) {
        const column = visibleColumns[i];
        const columnKey = column.key;
        rowToDisplay.push(
          <td key={'cell-' + row.id + '-' + columnKey}>
            {column.renderCell ? column.renderCell(row) : Util.formatText(row[columnKey])}
          </td>
        );
      }
      const isSelected = row.id === this.props.selectedRowId ||
        (bulkMode && selectedIds.indexOf(row.id) !== -1);
      const rowClassName = isSelected ? 'x-selected' : undefined;
      return (
        <tr
          key={'row-' + row.id}
          className={rowClassName}
          onClick={() => this.handleRowClick(row.id)}
        >
          {rowToDisplay}
        </tr>
      );
    });

    return (
      <table className='koifly-table'>
        <thead>
          <tr>{headerNodes}</tr>
        </thead>
        <tbody>{rowNodes}</tbody>
      </table>
    );
  }
}


Table.propTypes = {
  rows: arrayOf(shape({
    id: number.isRequired
  })),
  columns: arrayOf(shape({
    key: string.isRequired,
    label: string.isRequired,
    defaultSortingDirection: bool.isRequired,
    sortingKey: string,
    filter: object,
    icon: element,
    renderCell: func
  })).isRequired,
  columnFilters: object,
  onColumnFilterChange: func,
  currentPilotName: string,
  hiddenColumns: arrayOf(string),
  initialSortingField: string.isRequired,
  uiStateKey: string,
  storageKey: string,
  selectedRowId: oneOfType([number, string]),
  onRowClick: func,
  isBulkMode: bool,
  selectedIds: arrayOf(oneOfType([number, string])),
  onSelectionChange: func,
  isRowSelectable: func
};
