import React from 'react';
import { arrayOf, func, number, oneOfType, shape, string } from 'prop-types';
import echarts, { getChartRenderer } from '../../../utils/echarts';
import { getStatsTooltipOptions } from '../../../utils/chart-tooltip';


export default class BubbleChart extends React.Component {
  constructor(props) {
    super(props);
    this.chart = null;
    this.chartEl = null;
    this.setChartRef = this.setChartRef.bind(this);
    this.handleChartClick = this.handleChartClick.bind(this);
  }

  componentDidMount() {
    if (!this.chartEl) {
      return;
    }
    this.chart = echarts.init(this.chartEl, null, { renderer: getChartRenderer() });
    this.chart.on('click', this.handleChartClick);
    this.updateChart();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.chartData !== this.props.chartData ||
      prevProps.categories !== this.props.categories ||
      prevProps.altitudeUnit !== this.props.altitudeUnit ||
      prevProps.overlaySeries !== this.props.overlaySeries
    ) {
      this.updateChart();
    }
  }

  componentWillUnmount() {
    if (this.chart) {
      this.chart.off('click', this.handleChartClick);
      this.chart.dispose();
      this.chart = null;
    }
  }

  handleChartClick(params) {
    const data = params && params.data;
    if (data && data.flightIds) {
      this.props.onClick(data.flightIds);
    }
  }

  resize() {
    if (this.chart) {
      this.chart.resize();
    }
  }

  setChartRef(element) {
    this.chartEl = element;
  }

  buildOption() {
    const categories = this.props.categories || [];
    const chartData = this.props.chartData || [];
    const altitudeUnit = this.props.altitudeUnit;
    const formatValueSetting = this.props.formatValue;
    const formatAxisValueSetting = this.props.formatAxisValue;
    const formatOverlayValue = formatValueSetting || (value => value);
    const formatOverlayAxisValue = formatAxisValueSetting || (value => value);
    const points = ((chartData[0] && chartData[0].data) || [])
      .filter(point => Number(point.z) > 0 && Array.isArray(point.flightIds) && point.flightIds.length);
    const maxFlights = points.reduce((max, point) => Math.max(max, Number(point.z) || 0), 0);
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
      z: 5
    }));
    const leftYAxis = {
      type: 'value',
      min: 0,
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
              return formatOverlayAxisValue(value);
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
        trigger: 'item',
        formatter: function(params) {
          if (params && params.seriesType === 'line') {
            const formatted = formatOverlayValue(params.value);
            return `<b>${params.name}</b><br/>${params.seriesName}: <b>${formatted}</b>`;
          }
          const point = params && params.data;
          if (!point) {
            return '';
          }
          const category = categories[point.x] !== undefined ? categories[point.x] : point.x;
          return `
            <b>${category}</b>
            <br/>
            ${point.name}: <b>${point.value[2]}</b> flights
            <br/>
            (${point.from} ${altitudeUnit} - ${point.to} ${altitudeUnit})
          `;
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
      series: [ {
        type: 'scatter',
        yAxisIndex: 0,
        cursor: 'pointer',
        itemStyle: { opacity: 0.4 },
        data: points.map(point => ({
          value: [point.x, point.y, point.z],
          x: point.x,
          name: point.name,
          from: point.from,
          to: point.to,
          flightIds: point.flightIds,
          itemStyle: {
            color: point.color,
            opacity: 0.4
          }
        })),
        symbolSize: function(value) {
          const flights = Number(value[2]) || 0;
          if (!maxFlights || !flights) {
            return 5;
          }
          return Math.max(5, Math.min(30, 5 + Math.sqrt(flights / maxFlights) * 25));
        }
      } ].concat(overlaySeries)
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


BubbleChart.defaultProps = {
  id: 'bubbleChart'
};

BubbleChart.propTypes = {
  altitudeUnit: string,
  categories: arrayOf(oneOfType([string, number])),
  chartData: arrayOf(shape({
    data: arrayOf(shape({
      x: number.isRequired,
      y: number.isRequired,
      z: number.isRequired,
      name: string.isRequired,
      color: string.isRequired,
      from: number.isRequired,
      to: number.isRequired,
      flightIds: arrayOf(oneOfType([string, number]))
    })).isRequired
  })).isRequired,
  formatValue: func,
  formatAxisValue: func,
  id: string, // pass it if there is several charts of the same type on the page.
  onClick: func.isRequired,
  overlaySeries: arrayOf(shape({
    aggregation: string.isRequired,
    label: string.isRequired,
    color: string
  }))
};
