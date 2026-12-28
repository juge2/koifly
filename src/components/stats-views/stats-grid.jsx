import React from 'react';
import { arrayOf, func, number, object, shape, string } from 'prop-types';
import ReactGridLayout from 'react-grid-layout';
import StatsPane from './stats-pane';
import {
  STATS_PANE_CATALOG,
  getStatsPane
} from './stats-pane-catalog';
import {
  STATS_GRID_MARGIN,
  areStatsLayoutsEqual,
  buildMobileStatsLayout,
  getStatsGridMetrics,
  getStatsGridWidth,
  isStatsMobileViewport,
  removeStatsPane
} from './stats-layout';
import {
  getStatsAggregationOptions,
  resolveStatsAggregation
} from '../../utils/stats-aggregation';

require('./stats-grid.less');

const GRID_ROW_HEIGHT = 70;


function getViewportMetrics() {
  const docWidth = typeof document !== 'undefined' && document.documentElement
    ? document.documentElement.clientWidth
    : 0;
  const width = docWidth || (typeof window !== 'undefined' && window.innerWidth) || 1024;
  let isLarge = width >= 1040;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    isLarge = window.matchMedia('(min-width: 1040px)').matches;
  }
  return getStatsGridMetrics(width, isLarge);
}


function getUsedColumns(layout) {
  return (layout || []).reduce((max, item) => (
    Math.max(max, (Number(item.x) || 0) + (Number(item.w) || 0))
  ), 0);
}


export default class StatsGrid extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      isMobile: isStatsMobileViewport(),
      metrics: getViewportMetrics()
    };
    this.handleWindowResize = this.handleWindowResize.bind(this);
    this.handleLayoutChange = this.handleLayoutChange.bind(this);
    this.handleRemovePane = this.handleRemovePane.bind(this);
  }

  componentDidMount() {
    window.addEventListener('resize', this.handleWindowResize);
  }

  componentWillUnmount() {
    window.removeEventListener('resize', this.handleWindowResize);
  }

  handleWindowResize() {
    const isMobile = isStatsMobileViewport();
    const metrics = getViewportMetrics();
    const previous = this.state.metrics;
    if (isMobile !== this.state.isMobile ||
      metrics.defaultGridWidth !== previous.defaultGridWidth ||
      metrics.maxCols !== previous.maxCols) {
      this.setState({ isMobile, metrics });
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

  handleRemovePane(paneId) {
    const nextLayout = removeStatsPane(this.props.layout, paneId);
    if (!areStatsLayoutsEqual(nextLayout, this.props.layout)) {
      this.props.onChangeLayout(nextLayout);
    }
  }

  renderPane(item) {
    const pane = getStatsPane(item.i, this.props.catalog);
    if (!pane) {
      return null;
    }

    const content = this.props.renderPaneContent
      ? this.props.renderPaneContent(pane, item)
      : <div className='stats-pane-placeholder'>{pane.title}</div>;
    const aggregation = resolveStatsAggregation(
      pane.metric,
      pane.aggregation,
      this.props.aggregations && this.props.aggregations[pane.id]
    );
    const aggregationOptions = pane.chartType === 'bubble'
      ? []
      : getStatsAggregationOptions(pane.metric);
    const summary = this.props.renderPaneSummary
      ? this.props.renderPaneSummary(pane, item)
      : null;

    return (
      <div key={pane.id} className='stats-grid-item'>
        <StatsPane
          paneId={pane.id}
          title={pane.title}
          aggregation={aggregation}
          aggregationOptions={aggregationOptions}
          onAggregationChange={this.props.onAggregationChange}
          onRemove={this.handleRemovePane}
          onResize={() => {
            if (this.props.onPaneResize) {
              this.props.onPaneResize(pane.id);
            }
          }}
          summary={summary}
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

    const metrics = this.state.metrics;
    const usedCols = getUsedColumns(layout);
    const gridStyleWidth = getStatsGridWidth(usedCols, metrics);
    const cols = Math.max(metrics.maxCols, usedCols);
    const gridWidth = cols * metrics.columnWidth + (cols - 1) * STATS_GRID_MARGIN;

    return (
      <div className='stats-grid' style={{ width: `${gridStyleWidth}px` }}>
        {layout.length === 0
          ? this.renderEmpty()
          : (
            <ReactGridLayout
              className='stats-grid-layout'
              layout={layout}
              width={gridWidth}
              cols={cols}
              rowHeight={GRID_ROW_HEIGHT}
              margin={[STATS_GRID_MARGIN, STATS_GRID_MARGIN]}
              compactType='vertical'
              draggableHandle='.stats-pane-drag-handle'
              draggableCancel='.stats-pane-remove'
              resizeHandles={[ 'se' ]}
              onLayoutChange={this.handleLayoutChange}
            >
              {layout.map(item => this.renderPane(item))}
            </ReactGridLayout>
          )}
      </div>
    );
  }
}


StatsGrid.defaultProps = {
  aggregations: {},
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
  aggregations: object,
  catalog: arrayOf(shape({
    id: string.isRequired,
    title: string.isRequired
  })),
  onChangeLayout: func.isRequired,
  onAggregationChange: func,
  onPaneResize: func,
  renderPaneContent: func,
  renderPaneSummary: func
};
