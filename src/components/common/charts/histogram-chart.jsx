import React from 'react';
import { arrayOf, bool, func, number, oneOfType, shape, string } from 'prop-types';
import echarts, { getChartRenderer } from '../../../utils/echarts';
import { centerTooltipHighlight, getStatsTooltipOptions } from '../../../utils/chart-tooltip';
import Util from '../../../utils/util';


export default class HistogramChart extends React.Component {
  constructor(props) {
    super(props);
    this.chart = null;
    this.chartEl = null;
    this.categories = [];
    this.hoveredSeriesId = null;
    this.seriesSelectedById = {};
    this.tooltipScrollTimer = null;
    this.setChartRef = this.setChartRef.bind(this);
    this.handleChartClick = this.handleChartClick.bind(this);
    this.handleChartMouseOver = this.handleChartMouseOver.bind(this);
    this.handleChartGlobalOut = this.handleChartGlobalOut.bind(this);
    this.handleZrClick = this.handleZrClick.bind(this);
  }

  componentDidMount() {
    if (!this.chartEl) {
      return;
    }
    this.chart = echarts.init(this.chartEl, null, { renderer: getChartRenderer() });
    this.chart.on('click', this.handleChartClick);
    this.chart.on('mouseover', this.handleChartMouseOver);
    this.chart.on('globalout', this.handleChartGlobalOut);
    if (this.chart.getZr()) {
      this.chart.getZr().on('click', this.handleZrClick);
    }
    this.updateChart();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.chartData !== this.props.chartData ||
      prevProps.categories !== this.props.categories ||
      prevProps.isAirtime !== this.props.isAirtime ||
      prevProps.canSelect !== this.props.canSelect ||
      prevProps.overlaySeries !== this.props.overlaySeries
    ) {
      this.updateChart();
    }
  }

  componentWillUnmount() {
    if (this.tooltipScrollTimer) {
      clearTimeout(this.tooltipScrollTimer);
      this.tooltipScrollTimer = null;
    }
    if (this.chart) {
      this.chart.off('click', this.handleChartClick);
      this.chart.off('mouseover', this.handleChartMouseOver);
      this.chart.off('globalout', this.handleChartGlobalOut);
      if (this.chart.getZr()) {
        this.chart.getZr().off('click', this.handleZrClick);
      }
      this.chart.dispose();
      this.chart = null;
    }
  }

  handleChartClick(params) {
    if (!this.props.canSelect || !params) {
      return;
    }
    const category = this.categories[params.dataIndex];
    const value = category !== undefined ? category : params.name;
    if (this.props.onItemClick && params.componentType === 'series') {
      // Overlay line series are toggled from the summary buttons, not chart
      // item clicks.
      if (typeof params.seriesId === 'string' && params.seriesId.indexOf('overlay-') === 0) {
        return;
      }
      this.props.onItemClick(params, value);
      return;
    }
    this.props.onClick(value);
  }

  handleZrClick(e) {
    if (!this.props.canSelect || !this.props.onBackgroundClick || !this.chart) {
      return;
    }
    // Only clicks on the plot background (the axis column highlight) reach
    // here; clicks on bars, labels or other chart elements have a target.
    if (!e || e.target) {
      return;
    }
    const zrX = typeof e.zrX === 'number' ? e.zrX : e.offsetX;
    const zrY = typeof e.zrY === 'number' ? e.zrY : e.offsetY;
    if (typeof zrX !== 'number' || typeof zrY !== 'number') {
      return;
    }
    if (!this.chart.containPixel({ gridIndex: 0 }, [zrX, zrY])) {
      return;
    }
    const point = this.chart.convertFromPixel({ gridIndex: 0 }, [zrX, zrY]);
    if (!point || point.length === 0) {
      return;
    }
    const index = Math.round(Number(point[0]));
    if (!isFinite(index) || index < 0 || index >= this.categories.length) {
      return;
    }
    this.props.onBackgroundClick(this.categories[index], index);
  }

  handleChartMouseOver(params) {
    if (!params) {
      return;
    }
    const seriesId = params.seriesId ||
      (this.seriesIds ? this.seriesIds[params.seriesIndex] : null);
    if (!seriesId || seriesId === this.hoveredSeriesId) {
      return;
    }
    this.hoveredSeriesId = seriesId;
    if (this.chart && params.seriesIndex !== undefined && params.dataIndex !== undefined) {
      this.chart.dispatchAction({
        type: 'showTip',
        seriesIndex: params.seriesIndex,
        dataIndex: params.dataIndex
      });
    }
  }

  handleChartGlobalOut() {
    this.hoveredSeriesId = null;
  }

  resize() {
    if (this.chart) {
      this.chart.resize();
    }
  }

  scheduleTooltipScroll() {
    if (this.tooltipScrollTimer) {
      return;
    }
    this.tooltipScrollTimer = setTimeout(() => {
      this.tooltipScrollTimer = null;
      if (typeof document === 'undefined' || !this.props.id) {
        return;
      }
      const tooltipEl = document.getElementsByClassName(
        `stats-chart-tooltip-${String(this.props.id)}`
      )[0];
      centerTooltipHighlight(tooltipEl);
    }, 0);
  }

  setChartRef(element) {
    this.chartEl = element;
  }

  buildOption() {
    const categories = this.props.categories || [];
    const allChartData = this.props.chartData || [];
    const isAirtime = this.props.isAirtime;
    const formatValue = this.props.formatValue ||
      (isAirtime ? value => Util.formatTime(value) : value => value);
    const formatAxisValue = this.props.formatAxisValue ||
      (isAirtime ? value => Math.round(value / 60) : value => value);
    this.categories = categories;

    const seriesCount = series => {
      if (series.sortCount !== undefined && series.sortCount !== null) {
        return Number(series.sortCount) || 0;
      }
      return (series.data || []).reduce((sum, value) => sum + (Number(value) || 0), 0);
    };

    // Sites with no flights in the current range only add "0 (0%)" noise.
    // Biggest count first so it sits at the bottom of the stacked bar, with
    // the smallest count on top.
    const chartData = allChartData
      .filter(series => (
        (series.data || []).some(value => Number(value) !== 0)
      ))
      .sort((a, b) => seriesCount(b) - seriesCount(a));
    const hasSelectedSeries = chartData.some(series => series.selected);
    this.seriesSelectedById = {};
    this.seriesIds = chartData.map(series => {
      const seriesId = `site-${series.id}`;
      this.seriesSelectedById[seriesId] = Boolean(series.selected);
      return seriesId;
    });
    const totals = categories.map((category, index) => (
      chartData.reduce((sum, series) => (
        sum + (Number((series.data || [])[index]) || 0)
      ), 0)
    ));
    const overlaySeries = (this.props.overlaySeries || []).map(line => ({
      id: `overlay-${line.aggregation}`,
      name: line.label,
      type: 'line',
      yAxisIndex: 1,
      data: line.data,
      color: line.color,
      lineStyle: { width: 2, color: line.color },
      itemStyle: { color: line.color },
      symbol: 'circle',
      symbolSize: 6,
      connectNulls: false,
      z: 5,
      cursor: 'default'
    }));
    const leftYAxis = {
      type: 'value',
      min: 0,
      axisLabel: {
        formatter: function(value) {
          return formatAxisValue(value);
        }
      },
      splitLine: { lineStyle: { color: '#eee' } }
    };
    const yAxis = overlaySeries.length
      ? [
        leftYAxis,
        {
          type: 'value',
          position: 'right',
          scale: true,
          axisLabel: {
            color: '#666',
            formatter: function(value) {
              return formatAxisValue(value);
            }
          },
          splitLine: { show: false }
        }
      ]
      : leftYAxis;

    return {
      animation: false,
      grid: { left: 48, right: overlaySeries.length ? 48 : 16, top: 20, bottom: 30 },
      tooltip: {
        ...getStatsTooltipOptions(this),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: params => {
          const items = Array.isArray(params) ? params : [ params ];
          if (!items.length) {
            return '';
          }
          const dataIndex = items[0].dataIndex;
          const category = items[0].name;
          const total = totals[dataIndex] || 0;
          const barItems = items.filter(item => item.seriesType !== 'line');
          const lineItems = items.filter(item => item.seriesType === 'line');
          const positiveItems = barItems.filter(item => Number(item.value) > 0);
          if (!positiveItems.length && !lineItems.length) {
            return '';
          }
          // ECharts lists series in stacking order (bottom first). Reverse it
          // so the bottom chart segment is the bottom tooltip row.
          const rows = positiveItems.slice().reverse().map(item => {
            const value = formatValue(item.value);
            const percentage = total ? Math.round((Number(item.value) / total) * 100) : 0;
            const row = `${item.seriesName}: <b>${value}</b> (${percentage}%)`;
            const isSelected = Boolean(item.seriesId && this.seriesSelectedById[item.seriesId]);
            const isHovered = Boolean(item.seriesId && item.seriesId === this.hoveredSeriesId);
            return isSelected || isHovered ? `<strong>${row}</strong>` : row;
          }).join('<br/>');
          const overlayRows = lineItems
            .filter(item => item.value !== null && item.value !== undefined && !isNaN(item.value))
            .map(item => {
              const value = formatValue(item.value);
              const row = `${item.seriesName}: <b>${value}</b>`;
              const isHovered = Boolean(item.seriesId && item.seriesId === this.hoveredSeriesId);
              return isHovered ? `<strong>${row}</strong>` : row;
            })
            .join('<br/>');
          const parts = [ `<b>${category}</b>` ];
          if (barItems.length) {
            parts.push(`Total: <b>${formatValue(total)}</b>`);
          }
          if (rows) {
            parts.push(rows);
          }
          if (overlayRows) {
            parts.push(overlayRows);
          }
          this.scheduleTooltipScroll();
          return parts.join('<br/>');
        }
      },
      xAxis: {
        type: 'category',
        data: categories,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#999' } },
        axisLabel: { color: '#666' }
      },
      yAxis,
      series: chartData.map(series => ({
        id: `site-${series.id}`,
        name: series.name,
        type: 'bar',
        stack: 'total',
        yAxisIndex: 0,
        cursor: this.props.canSelect ? 'pointer' : 'default',
        itemStyle: {
          color: series.color,
          opacity: hasSelectedSeries && !series.selected ? 0.35 : 1
        },
        emphasis: {
          focus: 'series',
          itemStyle: { opacity: 1 }
        },
        selectedMode: 'multiple',
        select: {
          itemStyle: {
            borderColor: '#1F95C7',
            borderWidth: 1.5,
            opacity: 1
          }
        },
        data: (series.data || []).map(value => ({
          value,
          selected: Boolean(series.selected) && Number(value) > 0,
          itemStyle: {
            opacity: series.selected ? 1 : undefined
          }
        }))
      })).concat(overlaySeries)
    };
  }

  updateChart() {
    if (this.chart) {
      this.chart.setOption(this.buildOption(), { notMerge: true });
    }
  }

  render() {
    const style = { width: '100%', height: '100%' };

    return (
      <div id={this.props.id} ref={this.setChartRef} style={style}/>
    );
  }
}


HistogramChart.defaultProps = {
  canSelect: true,
  id: 'histogramChart',
  isAirtime: false,
  onClick: () => {}
};

HistogramChart.propTypes = {
  canSelect: bool,
  categories: arrayOf(oneOfType([string, number])),
  chartData: arrayOf(shape({
    name: string.isRequired,
    color: string,
    data: arrayOf(number).isRequired
  })).isRequired,
  formatValue: func,
  formatAxisValue: func,
  id: string, // pass it if there is several charts of the same type on the page.
  isAirtime: bool,
  onBackgroundClick: func,
  onClick: func,
  onItemClick: func,
  overlaySeries: arrayOf(shape({
    aggregation: string.isRequired,
    label: string.isRequired,
    color: string
  }))
};
