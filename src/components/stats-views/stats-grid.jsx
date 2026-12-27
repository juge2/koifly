import React from 'react';
import { arrayOf, func, number, shape, string } from 'prop-types';
import { Responsive, WidthProvider } from 'react-grid-layout';
import StatsPane from './stats-pane';
import {
  STATS_PANE_CATALOG,
  createDefaultStatsLayout,
  getAvailableStatsPanes,
  getStatsPane
} from './stats-pane-catalog';
import {
  addStatsPane,
  areStatsLayoutsEqual,
  buildMobileStatsLayout,
  isStatsMobileViewport,
  removeStatsPane
} from './stats-layout';

require('./stats-grid.less');

// eslint-disable-next-line new-cap
const ResponsiveGridLayout = WidthProvider(Responsive);
const GRID_BREAKPOINTS = { lg: 730 };
const GRID_COLS = { lg: 12 };


export default class StatsGrid extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      addOpen: false,
      isMobile: isStatsMobileViewport()
    };
    this.addWrapperRef = React.createRef();
    this.handleClickOutside = this.handleClickOutside.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleWindowResize = this.handleWindowResize.bind(this);
    this.handleLayoutChange = this.handleLayoutChange.bind(this);
    this.handleAddPane = this.handleAddPane.bind(this);
    this.handleRemovePane = this.handleRemovePane.bind(this);
    this.handleResetLayout = this.handleResetLayout.bind(this);
    this.toggleAddOpen = this.toggleAddOpen.bind(this);
    this.closeAddMenu = this.closeAddMenu.bind(this);
  }

  componentDidMount() {
    document.addEventListener('mousedown', this.handleClickOutside);
    document.addEventListener('touchstart', this.handleClickOutside);
    document.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('resize', this.handleWindowResize);
  }

  componentWillUnmount() {
    document.removeEventListener('mousedown', this.handleClickOutside);
    document.removeEventListener('touchstart', this.handleClickOutside);
    document.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('resize', this.handleWindowResize);
  }

  handleWindowResize() {
    const isMobile = isStatsMobileViewport();
    if (isMobile !== this.state.isMobile) {
      this.setState({ isMobile, addOpen: false });
    }
  }

  handleClickOutside(e) {
    if (this.state.addOpen && this.addWrapperRef.current &&
      !this.addWrapperRef.current.contains(e.target)) {
      this.closeAddMenu();
    }
  }

  handleKeyDown(e) {
    if (e.key === 'Escape' && this.state.addOpen) {
      this.closeAddMenu();
    }
  }

  handleLayoutChange(nextLayout) {
    if (this.state.isMobile) {
      return;
    }

    const normalized = (nextLayout || []).map(item => ({
      i: item.i,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h
    }));

    if (!areStatsLayoutsEqual(normalized, this.props.layout)) {
      this.props.onChangeLayout(normalized);
    }
  }

  handleAddPane(paneId) {
    const nextLayout = addStatsPane(this.props.layout, paneId, this.props.catalog);
    this.closeAddMenu();
    if (!areStatsLayoutsEqual(nextLayout, this.props.layout)) {
      this.props.onChangeLayout(nextLayout);
    }
  }

  handleRemovePane(paneId) {
    const nextLayout = removeStatsPane(this.props.layout, paneId);
    if (!areStatsLayoutsEqual(nextLayout, this.props.layout)) {
      this.props.onChangeLayout(nextLayout);
    }
  }

  handleResetLayout() {
    const nextLayout = createDefaultStatsLayout();
    if (!areStatsLayoutsEqual(nextLayout, this.props.layout)) {
      this.props.onChangeLayout(nextLayout);
    }
  }

  toggleAddOpen(e) {
    e.stopPropagation();
    this.setState(prev => ({ addOpen: !prev.addOpen }));
  }

  closeAddMenu() {
    this.setState({ addOpen: false });
  }

  renderToolbar() {
    const availablePanes = getAvailableStatsPanes(this.props.layout, this.props.catalog);

    return (
      <div className='stats-grid-toolbar'>
        <div className='stats-add-pane' ref={this.addWrapperRef}>
          <button
            type='button'
            className='stats-add-pane-button'
            aria-haspopup='true'
            aria-expanded={this.state.addOpen}
            onClick={this.toggleAddOpen}
          >
            Add pane
            <span className='stats-add-pane-caret'>{this.state.addOpen ? '\u25b2' : '\u25bc'}</span>
          </button>
          {this.state.addOpen && (
            <div className='stats-add-pane-dropdown' onClick={e => e.stopPropagation()}>
              {availablePanes.length === 0 ? (
                <div className='stats-add-pane-empty'>All panes added</div>
              ) : availablePanes.map(pane => (
                <button
                  key={pane.id}
                  type='button'
                  className='stats-add-pane-option'
                  onClick={() => this.handleAddPane(pane.id)}
                >
                  {pane.title}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type='button'
          className='stats-reset-layout-button'
          onClick={this.handleResetLayout}
        >
          Reset layout
        </button>
      </div>
    );
  }

  renderPane(item) {
    const pane = getStatsPane(item.i, this.props.catalog);
    if (!pane) {
      return null;
    }

    const content = this.props.renderPaneContent
      ? this.props.renderPaneContent(pane, item)
      : <div className='stats-pane-placeholder'>{pane.title}</div>;

    return (
      <div key={pane.id} className='stats-grid-item'>
        <StatsPane
          paneId={pane.id}
          title={pane.title}
          onRemove={this.handleRemovePane}
          onResize={() => {
            if (this.props.onPaneResize) {
              this.props.onPaneResize(pane.id);
            }
          }}
        >
          {content}
        </StatsPane>
      </div>
    );
  }

  renderEmpty() {
    return (
      <div className='stats-grid-empty'>
        No panes. Use Add pane to add one.
      </div>
    );
  }

  render() {
    const layout = Array.isArray(this.props.layout) ? this.props.layout : [];

    if (this.state.isMobile) {
      const mobileLayout = buildMobileStatsLayout(layout);
      return (
        <div className='stats-grid stats-grid-mobile'>
          {this.renderToolbar()}
          {layout.length === 0
            ? this.renderEmpty()
            : (
              <div className='stats-grid-mobile-list'>
                {mobileLayout.map(item => this.renderPane(item))}
              </div>
            )}
        </div>
      );
    }

    return (
      <div className='stats-grid'>
        {this.renderToolbar()}
        {layout.length === 0
          ? this.renderEmpty()
          : (
            <ResponsiveGridLayout
              className='stats-grid-layout'
              layouts={{ lg: layout }}
              breakpoints={GRID_BREAKPOINTS}
              cols={GRID_COLS}
              rowHeight={70}
              margin={[12, 12]}
              compactType='vertical'
              draggableHandle='.stats-pane-drag-handle'
              draggableCancel='.stats-pane-remove'
              resizeHandles={[ 'se' ]}
              onLayoutChange={this.handleLayoutChange}
            >
              {layout.map(item => this.renderPane(item))}
            </ResponsiveGridLayout>
          )}
      </div>
    );
  }
}


StatsGrid.defaultProps = {
  catalog: STATS_PANE_CATALOG
};

StatsGrid.propTypes = {
  layout: arrayOf(shape({
    i: string.isRequired,
    x: number,
    y: number,
    w: number,
    h: number
  })).isRequired,
  catalog: arrayOf(shape({
    id: string.isRequired,
    title: string.isRequired
  })),
  onChangeLayout: func.isRequired,
  onPaneResize: func,
  renderPaneContent: func
};
