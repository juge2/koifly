import React from 'react';
import { arrayOf, func, node, shape, string } from 'prop-types';
import {
  STATS_PANE_CATALOG,
  getAvailableStatsPanes
} from './stats-pane-catalog';

require('./stats-grid-toolbar.less');


export default class StatsGridToolbar extends React.Component {
  constructor() {
    super();
    this.state = { open: false };
    this.wrapperRef = React.createRef();
    this.handleClickOutside = this.handleClickOutside.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleAddPane = this.handleAddPane.bind(this);
    this.handleResetLayout = this.handleResetLayout.bind(this);
    this.toggleOpen = this.toggleOpen.bind(this);
    this.close = this.close.bind(this);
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
    if (this.state.open && this.wrapperRef.current &&
      !this.wrapperRef.current.contains(e.target)) {
      this.close();
    }
  }

  handleKeyDown(e) {
    if (e.key === 'Escape' && this.state.open) {
      this.close();
    }
  }

  handleAddPane(e, paneId) {
    e.stopPropagation();
    this.props.onAddPane(paneId);
    this.close();
  }

  handleResetLayout() {
    this.props.onResetLayout();
  }

  toggleOpen(e) {
    e.stopPropagation();
    this.setState(prev => ({ open: !prev.open }));
  }

  close() {
    this.setState({ open: false });
  }

  render() {
    const availablePanes = getAvailableStatsPanes(this.props.layout, this.props.catalog);

    return (
      <span className='stats-grid-toolbar'>
        <span className='stats-add-pane' ref={this.wrapperRef}>
          <button
            type='button'
            className='stats-add-pane-button'
            aria-haspopup='true'
            aria-expanded={this.state.open}
            onClick={this.toggleOpen}
          >
            Add pane
            <span className='stats-add-pane-caret'>{this.state.open ? '\u25b2' : '\u25bc'}</span>
          </button>
          {this.state.open && (
            <span className='stats-add-pane-dropdown' onClick={e => e.stopPropagation()}>
              {availablePanes.length === 0 ? (
                <span className='stats-add-pane-empty'>All panes added</span>
              ) : availablePanes.map(pane => (
                <button
                  key={pane.id}
                  type='button'
                  className='stats-add-pane-option'
                  onClick={e => this.handleAddPane(e, pane.id)}
                >
                  {pane.title}
                </button>
              ))}
            </span>
          )}
        </span>
        {this.props.children}
        <button
          type='button'
          className='stats-reset-layout-button'
          title='Reset panes, positions and sizes to the default layout. Filters and saved Views are not changed; the active View highlight is cleared.'
          onClick={this.handleResetLayout}
        >
          Reset layout
        </button>
      </span>
    );
  }
}


StatsGridToolbar.defaultProps = {
  catalog: STATS_PANE_CATALOG
};

StatsGridToolbar.propTypes = {
  layout: arrayOf(shape({
    i: string.isRequired
  })).isRequired,
  catalog: arrayOf(shape({
    id: string.isRequired,
    title: string.isRequired
  })),
  children: node,
  onAddPane: func.isRequired,
  onResetLayout: func.isRequired
};
