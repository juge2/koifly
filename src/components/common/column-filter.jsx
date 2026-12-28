import React from 'react';
import { arrayOf, bool, func, object, oneOfType, string } from 'prop-types';
import orderBy from 'lodash.orderby';
import { filterBySearch } from '../../utils/search';
import { normalizeTags } from '../../utils/tags';
import {
  DATE_FILTER_SHORTCUTS,
  isDateShortcutValue,
  resolveDateShortcut
} from '../../utils/date-filter-shortcuts';

require('./column-filter.less');


const DAY_MS = 86400000;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// --- helpers for the `format: 'date'` range filter ---
// The slider geometry runs over calendar time (timestamps), so every position
// maps to a real date. Integers (YYYYMMDD dateNums) are only the serialized
// filter/sort value.

function dateNumToParts(dateNum) {
  const s = String(dateNum).padStart(8, '0');
  return {
    year: Number(s.slice(0, 4)),
    month: Number(s.slice(4, 6)),
    day: Number(s.slice(6, 8))
  };
}

function dateNumToTimestamp(dateNum) {
  const { year, month, day } = dateNumToParts(dateNum);
  return Date.UTC(year, month - 1, day);
}

function timestampToDateNum(ts) {
  const d = new Date(ts);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

function dateNumToInputValue(dateNum) {
  const { year, month, day } = dateNumToParts(dateNum);
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function dateStrToDateNum(dateStr) {
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
}


export default class ColumnFilter extends React.Component {
  constructor() {
    super();
    this.state = { open: false, dropdownAlign: 'center', search: '' };
    this.wrapperRef = React.createRef();
    this.dropdownRef = React.createRef();
    this.rangeSliderRef = React.createRef();
    this.handleClickOutside = this.handleClickOutside.bind(this);
    this.toggleOpen = this.toggleOpen.bind(this);
    this.handleRangeMoveStart = this.handleRangeMoveStart.bind(this);
    this.handleRangeMove = this.handleRangeMove.bind(this);
    this.handleRangeMoveEnd = this.handleRangeMoveEnd.bind(this);
    this.handleRangePointerDown = this.handleRangePointerDown.bind(this);
    this.handleRangePointerEnd = this.handleRangePointerEnd.bind(this);
  }

  componentDidMount() {
    document.addEventListener('mousedown', this.handleClickOutside);
    document.addEventListener('touchstart', this.handleClickOutside);
  }

  componentDidUpdate(prevProps, prevState) {
    if (this.state.open && !prevState.open && this.dropdownRef.current) {
      this.positionDropdown();
    }
  }

  componentWillUnmount() {
    document.removeEventListener('mousedown', this.handleClickOutside);
    document.removeEventListener('touchstart', this.handleClickOutside);
    document.removeEventListener('mousemove', this.handleRangeMove);
    document.removeEventListener('mouseup', this.handleRangeMoveEnd);
  }

  handleClickOutside(e) {
    if (this.state.open && this.wrapperRef.current && !this.wrapperRef.current.contains(e.target)) {
      this.setState({ open: false });
    }
  }

  handleRangeChange(field, rawValue, currentV, bounds) {
    let fromNum = field === 'from' ? Number(rawValue) : Number(currentV.from);
    let toNum = field === 'to' ? Number(rawValue) : Number(currentV.to);

    // Fall back to the range bounds for missing or invalid values
    if (isNaN(fromNum) || currentV.from === '' || currentV.from === undefined) {
      fromNum = bounds.min;
    }
    if (isNaN(toNum) || currentV.to === '' || currentV.to === undefined) {
      toNum = bounds.max;
    }

    // Keep the range ordered: from <= to
    if (field === 'from' && fromNum > toNum) {
      fromNum = toNum;
    }
    if (field === 'to' && toNum < fromNum) {
      toNum = fromNum;
    }

    if (fromNum === bounds.min && toNum === bounds.max) {
      this.emitChange('All');
    } else {
      this.emitChange({ from: String(fromNum), to: String(toNum) });
    }
  }

  handleRangePointerDown(e) {
    this._dragOrigin = { x: e.clientX, y: e.clientY };
  }

  handleRangePointerEnd(e) {
    if (this._dragOrigin) {
      const moved = Math.abs(e.clientX - this._dragOrigin.x) + Math.abs(e.clientY - this._dragOrigin.y);
      this._dragOrigin = null;
      // A real drag (pointer moved) must not trigger the bar's click-to-move on release
      if (moved > 4) {
        this._suppressClickUntil = Date.now() + 350;
      }
    }
  }

  handleRangeBarClick(e, from, to, bounds) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;

    // Ignore interactions that bubble up from a thumb input, and clicks that
    // follow a drag (they are the tail of a thumb drag, not a bar click).
    if (e.target !== e.currentTarget) return;
    if (this._suppressClickUntil && Date.now() < this._suppressClickUntil) return;

    const pct = (e.clientX - rect.left) / rect.width;
    let value;
    if (this.isDateRange()) {
      const minTs = dateNumToTimestamp(bounds.min);
      const maxTs = dateNumToTimestamp(bounds.max);
      const maxOffset = Math.max(0, Math.round((maxTs - minTs) / DAY_MS));
      const offset = clamp(Math.round(pct * maxOffset), 0, maxOffset);
      value = timestampToDateNum(minTs + offset * DAY_MS);
    } else {
      value = clamp(Math.round(bounds.min + (bounds.max - bounds.min) * pct), bounds.min, bounds.max);
    }

    const field = Math.abs(value - from) <= Math.abs(to - value) ? 'from' : 'to';
    this.handleRangeChange(field, String(value), { from, to }, bounds);
  }

  handleRangeMoveStart(e, from, to, bounds) {
    if (e && e.button !== undefined && e.button !== 0) {
      return;
    }
    const slider = this.rangeSliderRef.current;
    if (!slider) {
      return;
    }
    const rect = slider.getBoundingClientRect();
    if (!rect.width) {
      return;
    }
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    if (e && e.stopPropagation) {
      e.stopPropagation();
    }

    if (this.isDateRange()) {
      const minTs = dateNumToTimestamp(bounds.min);
      const maxTs = dateNumToTimestamp(bounds.max);
      if (isNaN(minTs) || isNaN(maxTs)) {
        return;
      }
      const maxOffset = Math.max(0, Math.round((maxTs - minTs) / DAY_MS));
      const fromOff = clamp(Math.round((dateNumToTimestamp(Number(from)) - minTs) / DAY_MS), 0, maxOffset);
      const toOff = clamp(Math.round((dateNumToTimestamp(Number(to)) - minTs) / DAY_MS), 0, maxOffset);
      const startFromOff = Math.min(fromOff, toOff);
      const span = Math.abs(toOff - fromOff);
      if (span >= maxOffset) {
        return;
      }
      this._rangeMove = {
        isDate: true,
        startX: e && typeof e.clientX === 'number' ? e.clientX : 0,
        barWidth: rect.width,
        minTs,
        maxOffset,
        startFromOff,
        span,
        bounds
      };
    } else {
      const min = Number(bounds.min);
      const max = Number(bounds.max);
      if (!isFinite(min) || !isFinite(max) || max <= min) {
        return;
      }
      const fromNum = Number(from);
      const toNum = Number(to);
      if (!isFinite(fromNum) || !isFinite(toNum)) {
        return;
      }
      const startFrom = Math.min(fromNum, toNum);
      const span = Math.abs(toNum - fromNum);
      if (span >= max - min) {
        return;
      }
      this._rangeMove = {
        isDate: false,
        startX: e && typeof e.clientX === 'number' ? e.clientX : 0,
        barWidth: rect.width,
        min,
        max,
        startFrom,
        span,
        bounds
      };
    }

    document.addEventListener('mousemove', this.handleRangeMove);
    document.addEventListener('mouseup', this.handleRangeMoveEnd);
  }

  handleRangeMove(e) {
    const move = this._rangeMove;
    if (!move || !e) {
      return;
    }
    const dx = (typeof e.clientX === 'number' ? e.clientX : move.startX) - move.startX;
    if (dx !== 0) {
      this._suppressClickUntil = Date.now() + 350;
    }

    if (move.isDate) {
      const deltaOff = Math.round((dx / move.barWidth) * move.maxOffset);
      const maxFromOff = Math.max(0, move.maxOffset - move.span);
      const newFromOff = clamp(move.startFromOff + deltaOff, 0, maxFromOff);
      const newToOff = newFromOff + move.span;
      const newFrom = timestampToDateNum(move.minTs + newFromOff * DAY_MS);
      const newTo = timestampToDateNum(move.minTs + newToOff * DAY_MS);
      if (move.lastFrom === newFrom && move.lastTo === newTo) {
        return;
      }
      move.lastFrom = newFrom;
      move.lastTo = newTo;
      if (newFrom === Number(move.bounds.min) && newTo === Number(move.bounds.max)) {
        this.emitChange('All');
      } else {
        this.emitChange({ from: String(newFrom), to: String(newTo) });
      }
      return;
    }

    const delta = Math.round((dx / move.barWidth) * (move.max - move.min));
    const maxFrom = move.max - move.span;
    const newFrom = clamp(Math.round(move.startFrom + delta), move.min, maxFrom);
    const newTo = newFrom + move.span;
    if (move.lastFrom === newFrom && move.lastTo === newTo) {
      return;
    }
    move.lastFrom = newFrom;
    move.lastTo = newTo;
    if (newFrom <= move.min && newTo >= move.max) {
      this.emitChange('All');
    } else {
      this.emitChange({ from: String(newFrom), to: String(newTo) });
    }
  }

  handleRangeMoveEnd() {
    document.removeEventListener('mousemove', this.handleRangeMove);
    document.removeEventListener('mouseup', this.handleRangeMoveEnd);
    this._rangeMove = null;
  }

  handleRangeDateChange(field, isoStr, currentV, bounds) {
    const num = isoStr === '' ? null : dateStrToDateNum(isoStr);
    this.handleRangeInput(field, num === null ? '' : String(num), currentV, bounds);
  }

  handleRangeInput(field, rawValue, currentV, bounds) {
    const text = v => (v === '' || v === undefined || isNaN(Number(v))) ? '' : String(Number(v));

    let current = {};
    if (isDateShortcutValue(this.props.value)) {
      if (currentV && typeof currentV === 'object') {
        current = currentV;
      } else {
        current = resolveDateShortcut(this.props.value.shortcut) || {};
      }
    } else if (this.props.value && typeof this.props.value === 'object') {
      current = this.props.value;
    }
    const currentFrom = text(current.from);
    const currentTo = text(current.to);

    const changed = rawValue === '' ? '' : text(rawValue);
    const from = field === 'from' ? changed : currentFrom;
    const to = field === 'to' ? changed : currentTo;

    if (from === '' || to === '') {
      if (from === '' && to === '') {
        this.emitChange('All');
      } else {
        this.emitChange({ from, to });
      }
      return;
    }

    let fromNum = Number(from);
    let toNum = Number(to);
    if (fromNum > toNum) {
      if (field === 'from') {
        fromNum = toNum;
      } else {
        toNum = fromNum;
      }
    }

    if (fromNum === bounds.min && toNum === bounds.max) {
      this.emitChange('All');
    } else {
      this.emitChange({ from: String(fromNum), to: String(toNum) });
    }
  }

  isDateRange() {
    return this.props.column && this.props.column.filter && this.props.column.filter.format === 'date';
  }

  positionDropdown() {
    const dd = this.dropdownRef.current;
    const wrapper = this.wrapperRef.current;
    if (!dd || !wrapper) return;

    const margin = 8;
    const viewportWidth = window.innerWidth;
    const wrapperRect = wrapper.getBoundingClientRect();

    // --position: fixed-- so the measured width is stable and geometry is
    // resolved against the viewport, not the (narrow) icon wrapper.
    const width = Math.min(dd.offsetWidth, viewportWidth - 2 * margin);
    const midX = wrapperRect.left + wrapperRect.width / 2;

    let left;
    let align = 'center';
    if (midX - width / 2 >= margin && midX + width / 2 <= viewportWidth - margin) {
      left = midX - width / 2;
    } else if (wrapperRect.left + width <= viewportWidth - margin) {
      left = wrapperRect.left;
      align = 'left';
    } else if (wrapperRect.right - width >= margin) {
      left = wrapperRect.right - width;
      align = 'right';
    } else {
      left = margin;
      align = 'fit';
    }

    dd.style.left = `${Math.round(left)}px`;
    dd.style.top = `${Math.round(wrapperRect.bottom + 4)}px`;
    dd.style.width = `${Math.round(width)}px`;
    this.setState({ dropdownAlign: align });
  }

  getSelectOptions() {
    const { column, rows, currentPilotName } = this.props;
    const dataKey = column.filter.dataKey || column.sortingKey || column.key;
    const seen = {};
    const values = [];

    rows.forEach(row => {
      const v = row[dataKey];
      if (v !== undefined && v !== null && v !== '' && !seen[v]) {
        seen[v] = true;
        values.push(v);
      }
    });

    const sorted = orderBy(values, [ v => String(v).toUpperCase() ]);
    const pilots = currentPilotName
      ? sorted.filter(v => v !== currentPilotName)
      : sorted;

    return pilots;
  }

  isActive() {
    const { value } = this.props;
    if (!value || value === 'All') return false;
    if (isDateShortcutValue(value)) return true;
    if (value && value.from !== undefined) {
      if (value.from === '' && value.to === '') return false;
      const bounds = this.getRangeBounds();
      if (Number(value.from) === bounds.min && Number(value.to) === bounds.max) return false;
      return true;
    }
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'string') return value.trim() !== '';
    return true;
  }

  emitChange(filterValue) {
    this.props.onChange(this.props.column.key, filterValue);
  }

  getRangeBounds() {
    const { column, rows } = this.props;
    const dataKey = column.sortingKey || column.key;
    let min = Infinity;
    let max = -Infinity;

    rows.forEach(row => {
      const rawValue = row[dataKey];
      if (rawValue === null || rawValue === undefined || rawValue === '') {
        return;
      }
      const v = Number(rawValue);
      if (!isNaN(v)) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    });

    return { min: min === Infinity ? '' : min, max: max === -Infinity ? '' : max };
  }

  toggleOpen(e) {
    e.stopPropagation();
    this.setState(prev => ({ open: !prev.open, dropdownAlign: 'center', search: '' }));
  }

  isSelectedPilot(value, pilot) {
    return Array.isArray(value) && value.includes(pilot);
  }

  togglePilot(opt) {
    const { value } = this.props;
    const selected = Array.isArray(value) ? [ ...value ] : [];
    const idx = selected.indexOf(opt);
    if (idx === -1) {
      selected.push(opt);
    } else {
      selected.splice(idx, 1);
    }
    if (selected.length === 0) {
      this.emitChange('All');
    } else {
      this.emitChange(selected);
    }
  }

  isPilotColumn() {
    const dataKey = this.props.column.sortingKey || this.props.column.key;
    return /pilot/i.test(dataKey);
  }

  getFilteredSelectOptions() {
    return filterBySearch(this.getSelectOptions(), this.state.search);
  }

  getShownSelectOptions() {
    const options = this.getFilteredSelectOptions();
    const { currentPilotName } = this.props;
    if (currentPilotName && this.isPilotColumn()) {
      return [currentPilotName, ...options];
    }
    return options;
  }

  areSelectOptionsSelected(options) {
    const selected = Array.isArray(this.props.value) ? this.props.value : [];
    return options.length > 0 && options.every(opt => selected.includes(opt));
  }

  selectAllShownSelectOptions() {
    const options = this.getShownSelectOptions();
    if (!options.length) {
      return;
    }
    const selected = Array.isArray(this.props.value) ? this.props.value.slice() : [];
    options.forEach(opt => {
      if (!selected.includes(opt)) {
        selected.push(opt);
      }
    });
    this.emitChange(selected.length ? selected : 'All');
  }

  getTagOptions() {
    const { column, rows } = this.props;
    const dataKey = column.filter.dataKey || column.sortingKey || column.key;
    const seen = {};
    const values = [];

    rows.forEach(row => {
      normalizeTags(row[dataKey]).forEach(tag => {
        const key = tag.toLowerCase();
        if (!seen[key]) {
          seen[key] = true;
          values.push(tag);
        }
      });
    });

    const sorted = values.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    return filterBySearch(sorted, this.state.search);
  }

  isSelectedTag(value, tag) {
    if (!Array.isArray(value)) {
      return false;
    }
    const key = tag.toLowerCase();
    return value.some(selected => selected.toLowerCase() === key);
  }

  toggleTag(tag) {
    const selected = Array.isArray(this.props.value) ? this.props.value.slice() : [];
    const index = selected.findIndex(item => item.toLowerCase() === tag.toLowerCase());

    if (index === -1) {
      selected.push(tag);
    } else {
      selected.splice(index, 1);
    }

    this.emitChange(selected.length ? selected : 'All');
  }

  areTagOptionsSelected(options) {
    const selected = Array.isArray(this.props.value) ? this.props.value : [];
    return options.length > 0 && options.every(tag => this.isSelectedTag(selected, tag));
  }

  selectAllShownTagOptions() {
    const options = this.getTagOptions();
    if (!options.length) {
      return;
    }
    const selected = Array.isArray(this.props.value) ? this.props.value.slice() : [];
    options.forEach(tag => {
      if (!this.isSelectedTag(selected, tag)) {
        selected.push(tag);
      }
    });
    this.emitChange(selected.length ? selected : 'All');
  }

  renderRangeMoveHandle(from, to, bounds) {
    let lowPct;
    let highPct;

    if (this.isDateRange()) {
      const minTs = dateNumToTimestamp(bounds.min);
      const maxTs = dateNumToTimestamp(bounds.max);
      if (isNaN(minTs) || isNaN(maxTs)) {
        return null;
      }
      const maxOffset = Math.max(0, Math.round((maxTs - minTs) / DAY_MS));
      if (maxOffset <= 0) {
        return null;
      }
      const fromOff = clamp(Math.round((dateNumToTimestamp(Number(from)) - minTs) / DAY_MS), 0, maxOffset);
      const toOff = clamp(Math.round((dateNumToTimestamp(Number(to)) - minTs) / DAY_MS), 0, maxOffset);
      if (fromOff <= 0 && toOff >= maxOffset) {
        return null;
      }
      lowPct = (Math.min(fromOff, toOff) / maxOffset) * 100;
      highPct = (Math.max(fromOff, toOff) / maxOffset) * 100;
    } else {
      const min = Number(bounds.min);
      const max = Number(bounds.max);
      if (!isFinite(min) || !isFinite(max) || max <= min) {
        return null;
      }
      if (Number(from) <= min && Number(to) >= max) {
        return null;
      }
      const pctValue = value => clamp(((Number(value) - min) / (max - min)) * 100, 0, 100);
      lowPct = Math.min(pctValue(from), pctValue(to));
      highPct = Math.max(pctValue(from), pctValue(to));
    }

    const midPct = (lowPct + highPct) / 2;
    // The two dots sit 12.5% of the selected range width either side of the
    // centre (a 25% wide handle zone); CSS enforces a usable minimum width.
    const handleWidthPct = (highPct - lowPct) * 0.25;

    return (
      <span
        className='filter-range-move-handle'
        style={{ left: `${midPct}%`, width: `${handleWidthPct}%` }}
        title='Drag to shift the selected range'
        onMouseDown={e => this.handleRangeMoveStart(e, from, to, bounds)}
        onClick={e => e.stopPropagation()}
      >
        <span className='filter-range-move-dots' aria-hidden='true'>
          <span className='filter-range-move-dot'/>
          <span className='filter-range-move-dot'/>
          <span className='filter-range-move-dot'/>
          <span className='filter-range-move-dot'/>
        </span>
      </span>
    );
  }

  renderSearch() {
    return (
      <div className='filter-search'>
        <input
          type='search'
          className='filter-search-input'
          value={this.state.search}
          placeholder='Search…'
          aria-label='Search filter values'
          autoFocus={!this.props.isInline}
          onClick={e => e.stopPropagation()}
          onChange={e => this.setState({ search: e.target.value })}
        />
      </div>
    );
  }

  renderText() {
    const { value } = this.props;
    const textValue = value && value !== 'All' ? String(value) : '';

    return (
      <div className='filter-text'>
        <input
          type='search'
          className='filter-search-input filter-text-input'
          value={textValue}
          placeholder='Contains…'
          aria-label='Filter by text'
          autoFocus={!this.props.isInline}
          onClick={e => e.stopPropagation()}
          onChange={e => {
            const next = e.target.value;
            this.emitChange(next.trim() ? next : 'All');
          }}
        />
      </div>
    );
  }

  renderBulkSelect(options, allSelected, onSelectAll) {
    return (
      <div className='filter-bulk-actions'>
        <button
          type='button'
          className='filter-select-all'
          disabled={options.length === 0 || allSelected}
          onClick={e => {
            e.stopPropagation();
            onSelectAll();
          }}
        >
          Select all shown
        </button>
      </div>
    );
  }

  renderTags() {
    const { value } = this.props;
    const options = this.getTagOptions();

    return (
      <div className='filter-select'>
        {this.renderSearch()}
        {this.renderBulkSelect(options, this.areTagOptionsSelected(options), () => this.selectAllShownTagOptions())}
        <div
          className={'filter-option' + ((value === 'All' || !value) ? ' active' : '')}
          onClick={() => this.emitChange('All')}
        >
          <input type='checkbox' checked={value === 'All' || !value} readOnly={true} />
          All
        </div>
        {options.length === 0 && (
          <div className='filter-no-results'>No matches</div>
        )}
        {options.map(tag => (
          <div
            key={tag.toLowerCase()}
            className={'filter-option' + (this.isSelectedTag(value, tag) ? ' active' : '')}
            onClick={() => this.toggleTag(tag)}
          >
            <input type='checkbox' checked={this.isSelectedTag(value, tag)} readOnly={true} />
            {tag}
          </div>
        ))}
      </div>
    );
  }

  renderSelect() {
    const { value, currentPilotName } = this.props;
    const options = this.getFilteredSelectOptions();
    const shownOptions = this.getShownSelectOptions();

    return (
      <div className='filter-select'>
        {this.renderSearch()}
        {this.renderBulkSelect(shownOptions, this.areSelectOptionsSelected(shownOptions), () => this.selectAllShownSelectOptions())}
        <div
          className={'filter-option' + ((value === 'All' || !value) ? ' active' : '')}
          onClick={() => this.emitChange('All')}
        >
          <input type='checkbox' checked={value === 'All' || !value} readOnly={true} />
          All
        </div>
        {currentPilotName && this.isPilotColumn() && (
          <div
            className={'filter-option' + (this.isSelectedPilot(value, currentPilotName) ? ' active' : '')}
            onClick={() => this.togglePilot(currentPilotName)}
          >
            <input type='checkbox' checked={this.isSelectedPilot(value, currentPilotName)} readOnly={true} />
            Me
          </div>
        )}
        {options.length === 0 && (
          <div className='filter-no-results'>No matches</div>
        )}
        {options.map(opt => (
          <div
            key={opt}
            className={'filter-option' + (this.isSelectedPilot(value, opt) ? ' active' : '')}
            onClick={() => this.togglePilot(opt)}
          >
            <input type='checkbox' checked={this.isSelectedPilot(value, opt)} readOnly={true} />
            {opt}
          </div>
        ))}
      </div>
    );
  }

  renderDateShortcuts() {
    const { value } = this.props;
    const activeShortcut = isDateShortcutValue(value) ? value.shortcut : null;

    return (
      <div className='filter-date-shortcuts'>
        {DATE_FILTER_SHORTCUTS.map(shortcut => (
          <button
            key={shortcut.id}
            type='button'
            className={'filter-date-shortcut' + (activeShortcut === shortcut.id ? ' active' : '')}
            onClick={e => {
              e.stopPropagation();
              this.emitChange({ shortcut: shortcut.id });
            }}
          >
            {shortcut.label}
          </button>
        ))}
      </div>
    );
  }

  renderRangeDate() {
    const { value } = this.props;
    const bounds = this.getRangeBounds();

    const minTs = dateNumToTimestamp(bounds.min);
    const maxTs = dateNumToTimestamp(bounds.max);
    if (isNaN(minTs) || isNaN(maxTs)) {
      return <div className='filter-range'>No data</div>;
    }

    const maxOffset = Math.max(0, Math.round((maxTs - minTs) / DAY_MS));
    const total = maxOffset || 1;
    const offsetAt = n => {
      if (n === undefined || n === null || n === '' || isNaN(Number(n))) return null;
      return Math.round((dateNumToTimestamp(Number(n)) - minTs) / DAY_MS);
    };
    const dateNumAt = off => timestampToDateNum(minTs + clamp(off, 0, maxOffset) * DAY_MS);
    const pct = off => (clamp(off / total, 0, 1) * 100).toFixed(2) + '%';

    const shortcutRange = isDateShortcutValue(value)
      ? resolveDateShortcut(value.shortcut)
      : null;
    const rangeValue = shortcutRange || value;

    let from = bounds.min;
    let to = bounds.max;
    if (shortcutRange) {
      from = shortcutRange.from;
      to = shortcutRange.to;
    } else if (rangeValue && rangeValue.from !== undefined && rangeValue.from !== '') {
      const fromOff = offsetAt(rangeValue.from);
      if (fromOff !== null) from = dateNumAt(fromOff);
    }
    if (!shortcutRange && rangeValue && rangeValue.to !== undefined && rangeValue.to !== '') {
      const toOff = offsetAt(rangeValue.to);
      if (toOff !== null) to = dateNumAt(toOff);
    }
    if (from > to) {
      const swap = from;
      from = to;
      to = swap;
    }

    const fromOff = clamp(offsetAt(from), 0, maxOffset);
    const toOff = clamp(offsetAt(to), 0, maxOffset);

    return (
      <div className='filter-range'>
        {this.renderDateShortcuts()}
        <div
          className='filter-range-slider'
          ref={this.rangeSliderRef}
          style={{ '--low': pct(fromOff), '--high': pct(toOff) }}
          onMouseDown={this.handleRangePointerDown}
          onMouseUp={this.handleRangePointerEnd}
          onClick={e => this.handleRangeBarClick(e, from, to, bounds)}
        >
          <input
            type='range'
            className='filter-range-slider--from'
            min={0}
            max={maxOffset}
            step={1}
            value={fromOff}
            onChange={e => this.handleRangeChange('from', String(dateNumAt(Number(e.target.value))), { from, to }, bounds)}
          />
          <input
            type='range'
            className='filter-range-slider--to'
            min={0}
            max={maxOffset}
            step={1}
            value={toOff}
            onChange={e => this.handleRangeChange('to', String(dateNumAt(Number(e.target.value))), { from, to }, bounds)}
          />
          {this.renderRangeMoveHandle(from, to, bounds)}
        </div>
        <div className='filter-range-values'>
          <label className='filter-range-field'>
            <span className='filter-range-field-label'>From</span>
            <input
              type='date'
              className='filter-range-field-input filter-range-field-input--date'
              value={dateNumToInputValue(from)}
              onChange={e => this.handleRangeDateChange('from', e.target.value, { from, to }, bounds)}
            />
          </label>
          <span className='filter-range-sep'>–</span>
          <label className='filter-range-field'>
            <span className='filter-range-field-label'>To</span>
            <input
              type='date'
              className='filter-range-field-input filter-range-field-input--date'
              value={dateNumToInputValue(to)}
              onChange={e => this.handleRangeDateChange('to', e.target.value, { from, to }, bounds)}
            />
          </label>
        </div>
        <button
          type='button'
          className='filter-range-all'
          tabIndex='-1'
          onClick={e => {
            e.stopPropagation();
            this.emitChange('All');
          }}
        >
          All
        </button>
      </div>
    );
  }

  renderRange() {
    const { value } = this.props;
    const bounds = this.getRangeBounds();
    const min = Number(bounds.min);
    const max = Number(bounds.max);

    if (isNaN(min) || isNaN(max)) {
      return <div className='filter-range'>No data</div>;
    }

    let from = min;
    let to = max;
    if (value && value.from !== undefined && value.from !== '') {
      const n = Number(value.from);
      if (!isNaN(n)) from = n;
    }
    if (value && value.to !== undefined && value.to !== '') {
      const n = Number(value.to);
      if (!isNaN(n)) to = n;
    }
    if (from > to) {
      const swap = from;
      from = to;
      to = swap;
    }

    const pct = n => (((n - min) / (max - min)) * 100).toFixed(2) + '%';

    return (
      <div className='filter-range'>
        <div
          className='filter-range-slider'
          ref={this.rangeSliderRef}
          style={{ '--low': pct(from), '--high': pct(to) }}
          onMouseDown={this.handleRangePointerDown}
          onMouseUp={this.handleRangePointerEnd}
          onClick={e => this.handleRangeBarClick(e, from, to, bounds)}
        >
          <input
            type='range'
            className='filter-range-slider--from'
            min={min}
            max={max}
            step={1}
            value={from}
            onChange={e => this.handleRangeChange('from', e.target.value, { from, to }, bounds)}
          />
          <input
            type='range'
            className='filter-range-slider--to'
            min={min}
            max={max}
            step={1}
            value={to}
            onChange={e => this.handleRangeChange('to', e.target.value, { from, to }, bounds)}
          />
          {this.renderRangeMoveHandle(from, to, bounds)}
        </div>
        <div className='filter-range-values'>
          <label className='filter-range-field'>
            <span className='filter-range-field-label'>From</span>
            <input
              type='number'
              className='filter-range-field-input'
              min={min}
              max={max}
              step={1}
              value={String(from)}
              onChange={e => this.handleRangeInput('from', e.target.value, { from, to }, bounds)}
            />
          </label>
          <span className='filter-range-sep'>–</span>
          <label className='filter-range-field'>
            <span className='filter-range-field-label'>To</span>
            <input
              type='number'
              className='filter-range-field-input'
              min={min}
              max={max}
              step={1}
              value={String(to)}
              onChange={e => this.handleRangeInput('to', e.target.value, { from, to }, bounds)}
            />
          </label>
        </div>
        <button
          type='button'
          className='filter-range-all'
          tabIndex='-1'
          onClick={e => {
            e.stopPropagation();
            this.emitChange('All');
          }}
        >
          All
        </button>
      </div>
    );
  }

  render() {
    const { column, isInline } = this.props;
    const { open, dropdownAlign } = this.state;

    if (!column.filter) return null;

    // Inline mode renders just the editor, so it can be embedded in a filter
    // summary without the header filter icon and its dropdown positioning.
    if (isInline) {
      return (
        <div className='column-filter-inline'>
          {column.filter.type === 'select' && this.renderSelect()}
          {column.filter.type === 'tags' && this.renderTags()}
          {column.filter.type === 'range' && (this.isDateRange() ? this.renderRangeDate() : this.renderRange())}
          {column.filter.type === 'text' && this.renderText()}
        </div>
      );
    }

    return (
      <span className='column-filter-wrapper' ref={this.wrapperRef}>
        <span
          className={'column-filter-icon' + (this.isActive() ? ' active' : '')}
          onClick={this.toggleOpen}
        >
          <svg viewBox='0 0 16 16' width='14' height='14' className='filter-svg'>
            <path d='M2,2 L14,2 L9.5,8.5 L9.5,14 L6.5,14 L6.5,8.5 L2,2 Z' fill='none' stroke='currentColor' strokeWidth='1.5'
              strokeLinejoin='round'
            />
            <line x1='3.5' y1='2' x2='3.5' y2='3.5'
              stroke='currentColor' strokeWidth='1'
            />
            <line x1='12.5' y1='2' x2='12.5' y2='3.5'
              stroke='currentColor' strokeWidth='1'
            />
          </svg>
        </span>
        {open && (
          <div
            className={'column-filter-dropdown column-filter-dropdown--' + dropdownAlign}
            ref={this.dropdownRef}
            onClick={e => e.stopPropagation()}
          >
            <button
              type='button'
              className='filter-close'
              tabIndex='-1'
              onClick={() => this.setState({ open: false })}
            >
              <svg viewBox='0 0 12 12' width='12' height='12'
                fill='none' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'
              >
                <line x1='1' y1='1' x2='11' y2='11'/>
                <line x1='11' y1='1' x2='1' y2='11'/>
              </svg>
            </button>
            {column.filter.type === 'select' && this.renderSelect()}
            {column.filter.type === 'tags' && this.renderTags()}
            {column.filter.type === 'range' && (this.isDateRange() ? this.renderRangeDate() : this.renderRange())}
            {column.filter.type === 'text' && this.renderText()}
          </div>
        )}
      </span>
    );
  }
}


ColumnFilter.propTypes = {
  column: object.isRequired,
  rows: arrayOf(object).isRequired,
  value: oneOfType([string, arrayOf(string), object]),
  onChange: func.isRequired,
  currentPilotName: string,
  isInline: bool
};
