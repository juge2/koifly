import React from 'react';
import { arrayOf, bool, func, number, oneOfType, shape, string } from 'prop-types';
import echarts from '../../../utils/echarts';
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
  }

  componentDidMount() {
    if (!this.chartEl) {
      return;
    }
    this.chart = echarts.init(this.chartEl);
    this.chart.on('click', this.handleChartClick);
    this.chart.on('mouseover', this.handleChartMouseOver);
    this.chart.on('globalout', this.handleChartGlobalOut);
    this.updateChart();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.chartData !== this.props.chartData ||
      prevProps.categories !== this.props.categories ||
      prevProps.isAirtime !== this.props.isAirtime ||
      prevProps.canSelect !== this.props.canSelect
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
      this.chart.dispose();
      this.chart = null;
    }
  }

  handleChartClick(params) {
    if (!this.props.canSelect || !params) {
      return;
    }
    const category = this.categories[params.dataIndex];
    this.props.onClick(category !== undefined ? category : params.name);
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

    return {
      animation: false,
      grid: { left: 48, right: 16, top: 20, bottom: 30 },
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
          const positiveItems = items.filter(item => Number(item.value) > 0);
          if (!positiveItems.length) {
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
          const totalValue = formatValue(total);
          this.scheduleTooltipScroll();
          return `<b>${category}</b><br/>Total: <b>${totalValue}</b><br/>${rows}`;
        }
      },
      xAxis: {
        type: 'category',
        data: categories,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#999' } },
        axisLabel: { color: '#666' }
      },
      yAxis: {
        type: 'value',
        min: 0,
        axisLabel: {
          formatter: function(value) {
            return formatAxisValue(value);
          }
        },
        splitLine: { lineStyle: { color: '#eee' } }
      },
      series: chartData.map(series => ({
        id: `site-${series.id}`,
        name: series.name,
        type: 'bar',
        stack: 'total',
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
      }))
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
  isAirtime: false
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
  onClick: func.isRequired
};
