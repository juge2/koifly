import React from 'react';
import { arrayOf, bool, number, string } from 'prop-types';

require('./text-entries-value.less');


const DEFAULT_LIMIT = 80;
const DEFAULT_CONTEXT = 30;


function normalizeFilter(value) {
  if (typeof value !== 'string' || value === 'All') {
    return '';
  }
  return value.trim().toLowerCase();
}


/**
 * Renders a list of text entries with numbering, per-entry line breaks and
 * click-to-expand excerpts. An active text filter window reveals the matching
 * text with surrounding context.
 */
export default class TextEntriesValue extends React.Component {
  constructor(props) {
    super(props);
    this.state = { expanded: {} };
    this.toggleEntry = this.toggleEntry.bind(this);
  }

  toggleEntry(index, e) {
    if (e) {
      e.stopPropagation();
    }
    this.setState(prev => {
      const expanded = Object.assign({}, prev.expanded);
      if (expanded[index]) {
        delete expanded[index];
      } else {
        expanded[index] = true;
      }
      return { expanded };
    });
  }

  getDisplay(entry, index, needle) {
    const limit = this.props.limit;
    const context = this.props.context;

    if (this.state.expanded[index]) {
      return {
        text: entry,
        cutLeft: false,
        cutRight: false,
        expanded: true
      };
    }

    const matchIndex = needle ? entry.toLowerCase().indexOf(needle) : -1;
    if (matchIndex !== -1) {
      const start = Math.max(0, matchIndex - context);
      const end = Math.min(entry.length, matchIndex + needle.length + context);
      return {
        text: entry.slice(start, end),
        cutLeft: start > 0,
        cutRight: end < entry.length,
        expanded: false
      };
    }

    if (entry.length > limit) {
      return {
        text: entry.slice(0, limit),
        cutLeft: false,
        cutRight: true,
        expanded: false
      };
    }

    return {
      text: entry,
      cutLeft: false,
      cutRight: false,
      expanded: false
    };
  }

  render() {
    const entries = (this.props.entries || [])
      .filter(entry => typeof entry === 'string' && entry.trim() !== '');

    if (!entries.length) {
      return '—';
    }

    const needle = normalizeFilter(this.props.filterValue);

    return (
      <div className='text-entries-value'>
        {entries.map((entry, index) => {
          const display = this.getDisplay(entry, index, needle);
          const isTruncated = display.cutLeft || display.cutRight;

          return (
            <div key={index} className='text-entries-entry'>
              {this.props.isNumbered && (
                <span className='text-entries-number'>{`${index + 1}. `}</span>
              )}
              {display.cutLeft && <span className='text-entries-cut'>…</span>}
              <span className='text-entries-text'>{display.text}</span>
              {isTruncated && !display.expanded && (
                <button
                  type='button'
                  className='text-entries-toggle text-entries-more'
                  aria-label={`Show full entry ${index + 1}`}
                  onClick={e => this.toggleEntry(index, e)}
                >
                  …
                </button>
              )}
              {display.expanded && (
                <button
                  type='button'
                  className='text-entries-toggle text-entries-less'
                  aria-label={`Collapse entry ${index + 1}`}
                  onClick={e => this.toggleEntry(index, e)}
                >
                  less
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  }
}


TextEntriesValue.propTypes = {
  entries: arrayOf(string),
  isNumbered: bool,
  filterValue: string,
  limit: number,
  context: number
};

TextEntriesValue.defaultProps = {
  entries: [],
  isNumbered: true,
  filterValue: '',
  limit: DEFAULT_LIMIT,
  context: DEFAULT_CONTEXT
};
