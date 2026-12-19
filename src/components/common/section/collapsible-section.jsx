import React from 'react';
import { bool, func, node, string } from 'prop-types';
import uiStateService from '../../../services/ui-state-service';

require('./collapsible-section.less');


function readCollapsedSections() {
  const sections = uiStateService.getSetting('flightSectionsCollapsed', {});
  return sections && typeof sections === 'object' ? sections : {};
}


function writeCollapsedSection(sectionKey, isCollapsed) {
  const sections = Object.assign({}, readCollapsedSections(), {
    [sectionKey]: isCollapsed
  });
  uiStateService.setSetting('flightSectionsCollapsed', sections);
}


/**
 * Section with a title toggle. The open/collapsed state is persisted with the
 * pilot's UI state. Sorting/drag props are optional and managed by the parent.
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
    const {
      title,
      actions,
      children,
      sectionKey,
      isDraggable,
      isDragging,
      isDropTarget,
      onDragStart,
      onDragEnd,
      onDragOver,
      onDragLeave,
      onDrop
    } = this.props;
    const { isCollapsed } = this.state;

    const className = [
      'collapsible-section',
      isCollapsed ? 'x-collapsed' : '',
      isDragging ? 'x-dragging' : '',
      isDropTarget ? 'x-drop-target' : ''
    ].filter(Boolean).join(' ');

    return (
      <div
        className={className}
        data-section-key={sectionKey}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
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
          <div className='collapsible-section-header-right'>
            {actions && <div className='collapsible-section-actions'>{actions}</div>}
            {isDraggable && (
              <span
                className='collapsible-section-drag-handle'
                draggable='true'
                title='Drag to reorder section'
                aria-label={`Drag to reorder ${title}`}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
              >
                &#8801;
              </span>
            )}
          </div>
        </div>
        {!isCollapsed && <div className='collapsible-section-content'>{children}</div>}
      </div>
    );
  }
}


CollapsibleSection.defaultProps = {
  actions: null,
  children: null,
  isDraggable: false,
  isDragging: false,
  isDropTarget: false,
  onDragStart: null,
  onDragEnd: null,
  onDragOver: null,
  onDragLeave: null,
  onDrop: null
};

CollapsibleSection.propTypes = {
  actions: node,
  children: node,
  isDraggable: bool,
  isDragging: bool,
  isDropTarget: bool,
  onDragStart: func,
  onDragEnd: func,
  onDragOver: func,
  onDragLeave: func,
  onDrop: func,
  sectionKey: string.isRequired,
  title: string.isRequired
};
