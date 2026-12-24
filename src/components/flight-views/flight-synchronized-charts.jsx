import React from 'react';
import { arrayOf, func, number, object, shape, string } from 'prop-types';
import Altitude from '../../utils/altitude';
import chartService from '../../services/chart-service';
import Distance from '../../utils/distance';
import echarts from '../../utils/echarts';
import terrainProfileService from '../../services/terrain-profile-service';

require('./flight-synchronized-charts.less');


function findNearestTimeIndex(points, time) {
  if (!points || !points.length) {
    return null;
  }

  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (points[mid].airtimeInSeconds < time) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  if (low === 0) {
    return 0;
  }
  const previous = points[low - 1];
  const current = points[low];
  return Math.abs(previous.airtimeInSeconds - time) <= Math.abs(current.airtimeInSeconds - time)
    ? low - 1
    : low;
}


function toSeriesData(series) {
  return (series && series.data ? series.data : []).map(point => (
    Array.isArray(point) ? point : [point.x, point.y]
  ));
}


export default class FlightSynchronizedCharts extends React.Component {
  constructor(props) {
    super(props);
    this.container = null;
    this.chartEntries = [];
    this.hoverFrame = null;
    this.pendingHoverIndex = null;
    this.lastHoveredIndex = null;
    this.unmounted = false;

    this.setContainerRef = this.setContainerRef.bind(this);
    this.handleWindowResize = this.handleWindowResize.bind(this);
    this.handleContainerMouseLeave = this.handleContainerMouseLeave.bind(this);
  }

  componentDidMount() {
    this.unmounted = false;
    if (!this.container) {
      this.container = document.getElementById('charts-container');
    }
    if (this.container) {
      this.container.addEventListener('mouseleave', this.handleContainerMouseLeave);
    }
    window.addEventListener('resize', this.handleWindowResize);

    if (!this.props.flightPoints || !this.props.flightPoints.length) {
      return;
    }
    this.createCharts();
    this.updateOverlays();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.flightPoints !== this.props.flightPoints ||
      prevProps.chartTypes !== this.props.chartTypes ||
      prevProps.minAltitude !== this.props.minAltitude
    ) {
      this.recreateCharts();
      return;
    }

    if (prevProps.terrainProfile !== this.props.terrainProfile) {
      this.updateTerrainSeries();
    }

    if (
      prevProps.thermals !== this.props.thermals ||
      prevProps.selectedThermalIndex !== this.props.selectedThermalIndex ||
      prevProps.towTime !== this.props.towTime ||
      prevProps.xcRoute !== this.props.xcRoute ||
      prevProps.highlightedIndex !== this.props.highlightedIndex
    ) {
      this.updateOverlays();
    }
  }

  componentWillUnmount() {
    this.unmounted = true;
    window.removeEventListener('resize', this.handleWindowResize);
    if (this.container) {
      this.container.removeEventListener('mouseleave', this.handleContainerMouseLeave);
      this.container = null;
    }
    if (this.hoverFrame) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.hoverFrame);
      } else {
        clearTimeout(this.hoverFrame);
      }
      this.hoverFrame = null;
    }
    this.disposeCharts();
  }

  handleWindowResize() {
    this.chartEntries.forEach(entry => {
      entry.chart.resize();
    });
  }

  handleContainerMouseLeave() {
    this.pendingHoverIndex = null;
    this.lastHoveredIndex = null;
    this.hideTooltips();
    if (this.props.onPointHover) {
      this.props.onPointHover(null);
    }
  }

  handleZrMouseMove(event, entry) {
    const index = this.getPointIndexAtEvent(event, entry);
    if (index === null) {
      return;
    }
    this.queuePointHover(index);
  }

  handleZrClick(event, entry) {
    const index = this.getPointIndexAtEvent(event, entry);
    if (index !== null && this.props.onPointClick) {
      this.props.onPointClick(index);
    }
  }

  disposeCharts() {
    this.chartEntries.forEach(entry => {
      entry.chart.dispose();
    });
    this.chartEntries = [];
  }

  recreateCharts() {
    this.disposeCharts();
    this.hideTooltips();
    this.lastHoveredIndex = null;
    if (!this.props.flightPoints || !this.props.flightPoints.length) {
      return;
    }
    this.createCharts();
    this.updateOverlays();
  }

  createCharts() {
    const minAirtime = this.props.flightPoints[0].airtimeInSeconds;
    const maxAirtime = this.props.flightPoints[this.props.flightPoints.length - 1].airtimeInSeconds;
    const chartTypes = this.getChartTypes();
    const configs = this.getChartConfigs()
      .filter(config => chartTypes.indexOf(config.type) !== -1);

    configs.forEach(config => {
      const element = this.container
        ? this.container.querySelector(`#${config.renderTo}`)
        : document.getElementById(config.renderTo);
      if (!element) {
        return;
      }
      const chart = echarts.init(element);
      const entry = { chart, type: config.type, element };
      chart.getZr().on('mousemove', event => this.handleZrMouseMove(event, entry));
      chart.getZr().on('click', event => this.handleZrClick(event, entry));
      entry.chart.setOption(this.buildChartOption(config, minAirtime, maxAirtime), { notMerge: true });
      this.chartEntries.push(entry);
    });
  }

  setContainerRef(element) {
    this.container = element;
  }

  getPointIndexAtEvent(event, entry) {
    if (!event || !entry || !entry.chart) {
      return null;
    }
    const x = event.offsetX;
    const y = event.offsetY;
    if (typeof x !== 'number' || typeof y !== 'number') {
      return null;
    }
    if (!entry.chart.containPixel({ gridIndex: 0 }, [x, y])) {
      return null;
    }
    let converted;
    try {
      converted = entry.chart.convertFromPixel({ seriesIndex: 0 }, [x, y]);
    } catch (error) {
      return null;
    }
    if (!Array.isArray(converted)) {
      return null;
    }
    const airtime = Number(converted[0]);
    if (!Number.isFinite(airtime)) {
      return null;
    }
    return findNearestTimeIndex(this.props.flightPoints, airtime);
  }

  queuePointHover(index) {
    if (index === this.lastHoveredIndex && index === this.pendingHoverIndex) {
      return;
    }
    this.pendingHoverIndex = index;
    if (this.hoverFrame) {
      return;
    }

    const flush = () => {
      this.hoverFrame = null;
      if (this.unmounted) {
        return;
      }
      const nextIndex = this.pendingHoverIndex;
      if (nextIndex === null || nextIndex === this.lastHoveredIndex) {
        return;
      }
      this.lastHoveredIndex = nextIndex;
      this.showTooltipForIndex(nextIndex);
      this.props.onPointHover(nextIndex);
    };

    this.hoverFrame = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(flush)
      : setTimeout(flush, 16);
  }

  showTooltipForIndex(index) {
    this.chartEntries.forEach(entry => {
      entry.chart.dispatchAction({
        type: 'showTip',
        seriesIndex: 0,
        dataIndex: index
      });
    });
  }

  hideTooltips() {
    this.chartEntries.forEach(entry => {
      entry.chart.dispatchAction({ type: 'hideTip' });
    });
  }

  getChartTypes() {
    return this.props.chartTypes || ['altitude', 'lift', 'distance', 'glide'];
  }

  getChartConfigs() {
    const pilotAltUnit = Altitude.getUserAltitudeUnitShort();
    const pilotAltUnitName = Altitude.getUserAltitudeUnit();
    const pilotAltVelocityUnit = Altitude.getUserVelocityUnit();
    const pilotDistanceUnit = Distance.getUserDistanceUnitShort();
    const terrainProfile = this.props.terrainProfile;
    const formatAirtime = seconds => this.formatAirtime(seconds);
    const altitudeSeries = chartService.getAltitudeSeries(this.props.flightPoints);
    const terrainSeries = chartService.getTerrainSeries(terrainProfile, pilotAltUnitName);

    const altChartConfig = {
      type: 'altitude',
      renderTo: 'altitude-chart',
      title: 'Altitude',
      minYAxis: this.props.minAltitude,
      series: terrainSeries ? [altitudeSeries, terrainSeries] : [ altitudeSeries ],
      tooltipPointFormatter: params => {
        const point = params[0];
        const time = point.value[0];
        const altitude = point.value[1];
        let tooltip = `<span class='chart-tooltip-time'>${formatAirtime(time)}</span><br/>` +
          `<span>${altitude} ${pilotAltUnit}</span>`;

        const elevation = terrainProfileService.getElevationAt(terrainProfile, time);
        if (elevation !== null) {
          const terrain = Altitude.getAltitudeInGivenUnits(elevation, pilotAltUnitName);
          tooltip += `<br/><span>${Math.max(0, Math.round(altitude - terrain))} ${pilotAltUnit} AGL</span>`;
        }

        return tooltip;
      }
    };

    const liftChartConfig = {
      type: 'lift',
      renderTo: 'lift-chart',
      title: 'Lift',
      series: [ chartService.getLiftSeries(this.props.flightPoints, pilotAltVelocityUnit) ],
      tooltipPointFormatter: params => {
        const point = params[0];
        return `<span class='chart-tooltip-time'>${formatAirtime(point.value[0])}</span><br/>` +
          `<span>${point.value[1]} ${pilotAltVelocityUnit}</span>`;
      }
    };

    const launchDistChartConfig = {
      type: 'distance',
      renderTo: 'launch-distance-chart',
      title: 'Distance from launch',
      series: [ chartService.getDistanceFromLaunchSeries(this.props.flightPoints, pilotDistanceUnit) ],
      tooltipPointFormatter: params => {
        const point = params[0];
        return `<span class='chart-tooltip-time'>${formatAirtime(point.value[0])}</span><br/>` +
          `<span>${Number(point.value[1]).toFixed(3)} ${pilotDistanceUnit}</span>`;
      }
    };

    const glideRatioChartConfig = {
      type: 'glide',
      renderTo: 'glide-ratio-chart',
      title: 'Glide ratio to landing spot',
      series: [ chartService.getGlideRatioSeries(this.props.flightPoints) ],
      tooltipPointFormatter: params => {
        const point = params[0];
        const value = point.value[1] ? `<span>1 / ${Math.round(point.value[1])}</span>` : '<span>0</span>';
        return `<span class='chart-tooltip-time'>${formatAirtime(point.value[0])}</span><br/>${value}`;
      }
    };

    return [
      altChartConfig,
      liftChartConfig,
      launchDistChartConfig,
      glideRatioChartConfig
    ];
  }

  buildSeries(seriesList, config) {
    const chartSeries = (seriesList || []).map((series, index) => {
      const isTerrain = series && series.name === 'Terrain';
      const isFirst = index === 0;
      let seriesId = `series-${index}`;
      if (isTerrain) {
        seriesId = 'terrain';
      } else if (isFirst) {
        seriesId = 'main';
      }
      const result = {
        id: seriesId,
        name: series.name,
        type: 'line',
        data: toSeriesData(series),
        showSymbol: false,
        symbol: 'none',
        silent: isTerrain || series.enableMouseTracking === false,
        z: isTerrain ? 0 : 2,
        lineStyle: {
          color: series.color,
          width: series.lineWidth || (isTerrain ? 1 : 2)
        },
        itemStyle: { color: series.color },
        emphasis: {
          lineStyle: { width: series.lineWidth || 2 }
        }
      };

      if (isTerrain) {
        result.areaStyle = { color: 'rgba(141, 127, 114, 0.18)' };
      } else if (config.type === 'lift') {
        result.areaStyle = { color: 'rgba(255, 0, 0, 0.06)' };
      }
      return result;
    });

    if (config.type === 'altitude' && chartSeries.length === 1) {
      chartSeries.push({
        id: 'terrain',
        name: 'Terrain',
        type: 'line',
        data: [],
        showSymbol: false,
        symbol: 'none',
        silent: true,
        z: 0,
        lineStyle: { color: '#8d7f72', width: 1 },
        itemStyle: { color: '#8d7f72' },
        areaStyle: { color: 'rgba(141, 127, 114, 0.18)' }
      });
    }

    if (chartSeries[0]) {
      chartSeries[0].markArea = this.getMarkAreaOption();
      chartSeries[0].markLine = this.getMarkLineOption();
    }
    return chartSeries;
  }

  buildChartOption(config, minAirtime, maxAirtime) {
    const series = this.buildSeries(config.series, config);
    const yAxisOptions = {
      type: 'value',
      min: config.minYAxis,
      splitLine: { lineStyle: { color: '#eee' } },
      axisLabel: config.type === 'glide'
        ? {
          formatter: function(value) {
            return value ? `1/${Math.round(value)}` : '0';
          }
        }
        : { color: '#666' }
    };

    return {
      animation: false,
      grid: { left: 60, right: 20, top: 44, bottom: 32 },
      title: {
        text: config.title,
        left: 50,
        top: 6,
        textStyle: { fontSize: 14, fontWeight: 'normal', color: '#333' }
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
        borderWidth: 0,
        padding: [4, 6],
        axisPointer: {
          type: 'line',
          lineStyle: { color: '#aaa' }
        },
        formatter: params => config.tooltipPointFormatter(params)
      },
      xAxis: {
        type: 'value',
        min: minAirtime,
        max: maxAirtime,
        interval: this.getTickInterval(maxAirtime),
        axisLine: { onZero: false, lineStyle: { color: '#999' } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          color: '#666',
          formatter: value => this.formatXAxisLabel(value, maxAirtime)
        }
      },
      yAxis: yAxisOptions,
      series
    };
  }

  updateTerrainSeries() {
    const altitudeEntry = this.chartEntries.find(entry => entry.type === 'altitude');
    if (!altitudeEntry) {
      return;
    }
    const terrainSeries = chartService.getTerrainSeries(
      this.props.terrainProfile,
      Altitude.getUserAltitudeUnit()
    );
    const series = terrainSeries
      ? {
        id: 'terrain',
        type: 'line',
        data: toSeriesData(terrainSeries)
      }
      : {
        id: 'terrain',
        type: 'line',
        data: []
      };
    altitudeEntry.chart.setOption({ series: [ series ] });
  }

  updateOverlays() {
    const markArea = this.getMarkAreaOption();
    const markLine = this.getMarkLineOption();
    this.chartEntries.forEach(entry => {
      entry.chart.setOption({
        series: [
          {
            id: 'main',
            markArea,
            markLine
          }
        ]
      });
    });
  }

  getThermalBand(thermal, index, isSelected) {
    const points = this.props.flightPoints || [];
    const fromPoint = points[thermal.startIndex];
    const toPoint = points[thermal.endIndex];

    if (!fromPoint || !toPoint) {
      return null;
    }

    return {
      id: isSelected ? 'koi-selected-thermal' : `koi-thermal-${index}`,
      from: fromPoint.airtimeInSeconds,
      to: toPoint.airtimeInSeconds,
      color: isSelected ? 'rgba(65, 166, 105, 0.35)' : 'rgba(65, 166, 105, 0.15)',
      borderColor: isSelected ? '#41A669' : undefined,
      borderWidth: isSelected ? 1 : 0,
      zIndex: isSelected ? 1 : 0
    };
  }

  getThermalPlotBands() {
    const thermals = this.props.thermals || [];
    const bands = thermals
      .map((thermal, index) => (
        index === this.props.selectedThermalIndex
          ? null
          : this.getThermalBand(thermal, index, false)
      ))
      .filter(band => band);
    const selectedBand = this.getSelectedThermalBand();

    if (selectedBand) {
      bands.push(selectedBand);
    }

    return bands;
  }

  getTowBand() {
    const { towTime, flightPoints } = this.props;
    if (!towTime || !flightPoints || !flightPoints.length) {
      return null;
    }

    const start = flightPoints[0].airtimeInSeconds;

    return {
      id: 'koi-tow',
      from: start,
      to: start + towTime,
      color: 'rgba(224, 138, 46, 0.18)',
      borderColor: '#E08A2E',
      borderWidth: 1,
      zIndex: 0,
      label: {
        text: 'Tow',
        style: {
          color: '#E08A2E',
          fontSize: '11px',
          fontWeight: 'bold'
        }
      }
    };
  }

  getPlotBands() {
    const bands = [];
    const towBand = this.getTowBand();

    if (towBand) {
      bands.push(towBand);
    }

    return bands.concat(this.getThermalPlotBands());
  }

  getMarkAreaOption() {
    const bands = this.getPlotBands();
    if (!bands.length) {
      return { silent: true, data: [] };
    }

    return {
      silent: true,
      data: bands.map(band => {
        const start = {
          xAxis: band.from,
          itemStyle: {
            color: band.color,
            borderColor: band.borderColor,
            borderWidth: band.borderWidth || 0
          }
        };
        if (band.label) {
          start.label = {
            show: true,
            position: 'insideTopLeft',
            formatter: band.label.text,
            color: band.label.style.color,
            fontSize: 11,
            fontWeight: 'bold'
          };
        }
        return [start, { xAxis: band.to }];
      })
    };
  }

  getXcRoutePlotLines() {
    const route = this.props.xcRoute || [];
    const points = this.props.flightPoints || [];
    const colors = {
      start: '#41A669',
      turnpoint: '#1F95C7',
      finish: '#C95050'
    };

    return route.map((point, index) => {
      const flightPoint = points[point.index];
      if (!flightPoint) {
        return null;
      }

      let label;
      if (point.role === 'start') {
        label = 'S';
      } else if (point.role === 'finish') {
        label = 'F';
      } else {
        label = point.label.replace('TP', '');
      }
      const color = colors[point.role] || colors.turnpoint;

      return {
        id: `koi-xc-${index}`,
        value: flightPoint.airtimeInSeconds,
        color,
        width: 1,
        dashStyle: 'Dash',
        zIndex: 3,
        label: {
          text: label,
          style: {
            color,
            fontSize: '11px',
            fontWeight: 'bold'
          }
        }
      };
    }).filter(line => line);
  }

  getHighlightedPlotLine() {
    const index = this.props.highlightedIndex;
    const points = this.props.flightPoints || [];
    const point = (index !== null && index !== undefined) ? points[index] : null;
    if (!point) {
      return null;
    }
    return {
      id: 'koi-selected',
      value: point.airtimeInSeconds,
      color: '#1F95C7',
      width: 2,
      zIndex: 4
    };
  }

  getMarkLineOption() {
    const lines = this.getXcRoutePlotLines();
    const highlighted = this.getHighlightedPlotLine();
    if (highlighted) {
      lines.push(highlighted);
    }

    return {
      silent: true,
      symbol: ['none', 'none'],
      data: lines.map(line => ({
        xAxis: line.value,
        lineStyle: {
          color: line.color,
          width: line.width,
          type: line.dashStyle === 'Dash' ? 'dashed' : 'solid'
        },
        label: line.label
          ? {
            show: true,
            position: 'insideEndTop',
            formatter: line.label.text,
            color: line.label.style.color,
            fontSize: 11,
            fontWeight: 'bold'
          }
          : { show: false }
      }))
    };
  }

  getSelectedThermalBand() {
    const thermals = this.props.thermals || [];
    const thermal = thermals[this.props.selectedThermalIndex];

    if (!thermal) {
      return null;
    }

    return this.getThermalBand(thermal, this.props.selectedThermalIndex, true);
  }

  getTickInterval(maxAirtime) {
    const isSmallScreen = document.body.clientWidth < 600;
    if (maxAirtime < 5 * 60) {
      return 30;
    }
    if (maxAirtime < 10 * 60) {
      return 60;
    }
    if (maxAirtime > 5 * 3600) {
      return 3600;
    }

    // Depending on how many hours was the flight, tick every 5 min, 10 min, 15 min, etc.
    const hour = Math.floor(maxAirtime / 3600);
    return (hour + 1) * 5 * 60 * (isSmallScreen ? 2 : 1);
  }

  formatXAxisLabel(value, maxAirtime) {
    if (value === 0) {
      return '0';
    }
    if (maxAirtime < 5 * 60) {
      const min = Math.floor(value / 60);
      const sec = value % 60;
      return `${min}:${sec} min`;
    }

    const hour = Math.floor(value / 3600);
    if ((value % 3600) === 0) {
      return `${hour} h`;
    }
    const min = Math.floor((value - hour * 3600) / 60);
    return `${min} min`;
  }

  formatAirtime(seconds) {
    const total = Math.max(0, Math.round(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainingSeconds = total % 60;
    const pad = value => (value < 10 ? `0${value}` : value);
    const time = `${minutes}:${pad(remainingSeconds)}`;

    return hours ? `${hours}:${pad(minutes)}:${pad(remainingSeconds)}` : time;
  }

  render() {
    if (!this.props.flightPoints || !this.props.flightPoints.length) {
      return null;
    }

    const chartTypes = this.getChartTypes();
    return (
      <div id='charts-container' ref={this.setContainerRef}>
        {chartTypes.includes('altitude') && <div id='altitude-chart' className='chart'/>}
        {chartTypes.includes('lift') && <div id='lift-chart' className='chart'/>}
        {chartTypes.includes('distance') && <div id='launch-distance-chart' className='chart'/>}
        {chartTypes.includes('glide') && <div id='glide-ratio-chart' className='chart'/>}
      </div>
    );
  }
}


FlightSynchronizedCharts.defaultProps = {
  selectedThermalIndex: null,
  terrainProfile: null,
  thermals: [],
  towTime: null,
  xcRoute: null
};

FlightSynchronizedCharts.propTypes = {
  chartTypes: arrayOf(string),
  flightPoints: arrayOf(shape({
    altInPilotUnit: number.isRequired,
    lat: number.isRequired,
    lng: number.isRequired,
    airtimeInSeconds: number.isRequired
  })),
  highlightedIndex: number,
  minAltitude: number,
  onPointClick: func,
  onPointHover: func.isRequired,
  selectedThermalIndex: number,
  terrainProfile: object,
  thermals: arrayOf(object),
  towTime: number,
  xcRoute: arrayOf(object)
};
