import React from 'react';
import { arrayOf, func, number, oneOfType, shape, string } from 'prop-types';
import echarts from '../../../utils/echarts';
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
    this.chart = echarts.init(this.chartEl);
    this.chart.on('click', this.handleChartClick);
    this.updateChart();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.chartData !== this.props.chartData ||
      prevProps.categories !== this.props.categories ||
      prevProps.altitudeUnit !== this.props.altitudeUnit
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
    const points = ((chartData[0] && chartData[0].data) || [])
      .filter(point => Number(point.z) > 0 && Array.isArray(point.flightIds) && point.flightIds.length);
    const maxFlights = points.reduce((max, point) => Math.max(max, Number(point.z) || 0), 0);

    return {
      animation: false,
      grid: { left: 48, right: 16, top: 20, bottom: 30 },
      tooltip: {
        ...getStatsTooltipOptions(this),
        trigger: 'item',
        formatter: function(params) {
          const point = params.data;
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
      yAxis: {
        type: 'value',
        min: 0,
        splitLine: { lineStyle: { color: '#eee' } }
      },
      series: [ {
        type: 'scatter',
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
      } ]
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
  id: string, // pass it if there is several charts of the same type on the page.
  onClick: func.isRequired
};
