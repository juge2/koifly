import React from 'react';
import { arrayOf, bool, func, number, shape, string } from 'prop-types';
import echarts, { getChartRenderer } from '../../../utils/echarts';
import { getStatsTooltipOptions } from '../../../utils/chart-tooltip';
import Util from '../../../utils/util';


export default class PieChart extends React.Component {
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
      prevProps.isAirtime !== this.props.isAirtime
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
    if (data && data.siteId !== undefined && data.siteId !== null) {
      this.props.onClick(data.siteId);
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
    const isAirtime = this.props.isAirtime;
    const formatValueSetting = this.props.formatValue;
    const series = (this.props.chartData || []).map(chartSeries => ({
      type: 'pie',
      radius: '85%',
      center: ['50%', '50%'],
      selectedMode: 'single',
      selectedOffset: 6,
      label: { show: false },
      labelLine: { show: false },
      data: (chartSeries.data || []).map(point => ({
        name: point.name,
        value: point.y,
        selected: Boolean(point.sliced),
        itemStyle: point.color ? { color: point.color } : undefined,
        siteId: point.siteId
      }))
    }));

    return {
      animation: false,
      tooltip: {
        ...getStatsTooltipOptions(this),
        trigger: 'item',
        formatter: function(params) {
          const formatValue = formatValueSetting ||
            (isAirtime ? value => Util.formatTime(value) : value => value);
          const rawValue = formatValue(params.value);
          const value = rawValue === null || rawValue === undefined ? params.value : rawValue;
          return `<b>${params.name}</b><br/>${value} (${params.percent}%)`;
        }
      },
      series
    };
  }

  updateChart() {
    if (this.chart) {
      this.chart.setOption(this.buildOption(), { notMerge: true });
    }
  }

  render() {
    const style = { width: '100%', height: '100%' };

    return <div id={this.props.id} ref={this.setChartRef} style={style}/>;
  }
}


PieChart.defaultProps = {
  id: 'pieChart',
  isAirtime: false
};

PieChart.propTypes = {
  chartData: arrayOf(shape({
    data: arrayOf(shape({
      color: string,
      name: string.isRequired,
      y: number.isRequired,
      sliced: bool
    })).isRequired
  })).isRequired,
  id: string, // pass it if there is several charts of the same type on the page.
  formatValue: func,
  isAirtime: bool,
  onClick: func.isRequired
};
