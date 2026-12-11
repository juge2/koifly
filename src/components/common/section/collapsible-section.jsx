import React from 'react';
import { node, string } from 'prop-types';

require('./collapsible-section.less');


const STORAGE_KEY = 'koifly-flight-sections-collapsed';


function readCollapsedSections() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) || {}) : {};
  } catch (e) {
    return {};
  }
}


function writeCollapsedSection(sectionKey, isCollapsed) {
  try {
    const sections = readCollapsedSections();
    sections[sectionKey] = isCollapsed;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sections));
  } catch (e) { /* ignore */ }
}


/**
 * Section with a title toggle. The open/collapsed state is remembered in the
 * browser, so it is kept for the next visit to any flight.
 */
export default class CollapsibleSection extends React.Component {
  constructor(props) {
    super(props);
    this.state = { isCollapsed: Boolean(readCollapsedSections()[props.sectionKey]) };
    this.handleToggle = this.handleToggle.bind(this);
  }

  handleToggle() {
    this.setState(previousState => {
      const isCollapsed = !previousState.isCollapsed;
      writeCollapsedSection(this.props.sectionKey, isCollapsed);
      return { isCollapsed };
    });
  }

  render() {
    const { title, actions, children } = this.props;
    const { isCollapsed } = this.state;

    return (
      <div className={'collapsible-section' + (isCollapsed ? ' x-collapsed' : '')}>
        <div className='collapsible-section-header'>
          <button
            type='button'
            className='collapsible-section-toggle'
            aria-expanded={!isCollapsed}
            title={(isCollapsed ? 'Show ' : 'Hide ') + title}
            onClick={this.handleToggle}
          >
            <span className='collapsible-section-caret' aria-hidden='true'>
              {isCollapsed ? '\u25b6' : '\u25bc'}
            </span>
            <span className='collapsible-section-title'>{title}</span>
          </button>
          {actions && <div className='collapsible-section-actions'>{actions}</div>}
        </div>
        {!isCollapsed && <div className='collapsible-section-content'>{children}</div>}
      </div>
    );
  }
}


CollapsibleSection.defaultProps = {
  actions: null,
  children: null
};

CollapsibleSection.propTypes = {
  actions: node,
  children: node,
  sectionKey: string.isRequired,
  title: string.isRequired
};
