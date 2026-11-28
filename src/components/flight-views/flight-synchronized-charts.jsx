import React from 'react';
import { arrayOf, func, number, object, shape, string } from 'prop-types';
import Altitude from '../../utils/altitude';
import chartService from '../../services/chart-service';
import Distance from '../../utils/distance';
import Highcharts from 'highcharts';
import terrainProfileService from '../../services/terrain-profile-service';

require('./flight-synchronized-charts.less');


export default class FlightSynchronizedCharts extends React.Component {
  constructor(props) {
    super(props);
    this.container = null;
    this.charts = null;

    this.handleChartHoverListener = this.handleChartHoverListener.bind(this);
    this.handleChartLeaveListener = this.handleChartLeaveListener.bind(this);
    this.handleChartClickListener = this.handleChartClickListener.bind(this);
  }

  componentDidMount() {
    if (!this.props.flightPoints || !this.props.flightPoints.length) {
      return;
    }

    // Adding a method to Highcharts Point prototype.
    // Highlight a point by showing tooltip, setting hover state and draw crosshair
    Highcharts.Point.prototype.koiHighlight = function(event) {
      event = this.series.chart.pointer.normalize(event);
      this.onMouseOver(); // Show the hover marker
      this.series.chart.tooltip.refresh(this); // Show the tooltip
      this.series.chart.xAxis[0].drawCrosshair(event, this); // Show the crosshair
    };

    this.createCharts();

    this.container = document.getElementById('charts-container');
    if (this.container) {
      ['mousemove', 'touchmove', 'touchstart'].forEach(eventType => {
        this.container.addEventListener(eventType, this.handleChartHoverListener);
      });
      this.container.addEventListener('mouseleave', this.handleChartLeaveListener);
      this.container.addEventListener('click', this.handleChartClickListener);
    }

    // Override the reset function, we don't need to hide the tooltips and crosshairs.
    this.charts.forEach(chartInstance => {
      chartInstance.pointer.reset = function() {
        return undefined;
      };
    });

    this.highlightPoint(this.props.highlightedIndex);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.flightPoints !== this.props.flightPoints ||
      prevProps.terrainProfile !== this.props.terrainProfile
    ) {
      this.recreateCharts();
      return;
    }

    if (prevProps.thermals !== this.props.thermals) {
      this.recreateCharts();
    } else if (prevProps.selectedThermalIndex !== this.props.selectedThermalIndex) {
      this.updateSelectedThermalBand();
    }

    if (prevProps.xcRoute !== this.props.xcRoute) {
      this.updateXcPlotLines();
    }

    if (prevProps.towTime !== this.props.towTime) {
      this.updateTowBand();
    }

    if (prevProps.highlightedIndex !== this.props.highlightedIndex) {
      this.highlightPoint(this.props.highlightedIndex);
    }
  }

  componentWillUnmount() {
    if (this.container) {
      ['mousemove', 'touchmove', 'touchstart'].forEach(eventType => {
        this.container.removeEventListener(eventType, this.handleChartHoverListener);
      });
      this.container.removeEventListener('mouseleave', this.handleChartLeaveListener);
      this.container.removeEventListener('click', this.handleChartClickListener);
      this.container = null;
    }

    if (this.charts) {
      this.charts.forEach(chart => chart.destroy());
      this.charts = null;
    }
  }

  handleChartHoverListener(e) {
    if (!this.charts) {
      return;
    }

    let hoveredIndex = null;
    this.charts.forEach(chart => {
      // Find coordinates within the chart
      const event = chart.pointer.normalize(e);
      const isInsidePlot = chart.isInsidePlot(
        event.chartX - chart.plotLeft,
        event.chartY - chart.plotTop
      );

      // Only the plotted area should drive the replay time. Moves over chart
      // titles, axes and the space between charts must not change it.
      if (!isInsidePlot) {
        return;
      }

      // Get the hovered point
      const point = chart.series[0] && chart.series[0].searchPoint(event, true);
      if (point) {
        point.koiHighlight(e);
        hoveredIndex = point.index;
      }
    });

    if (hoveredIndex !== null) {
      this.props.onPointHover(hoveredIndex);
    }
  }

  handleChartClickListener(e) {
    if (!this.charts || !this.props.onPointClick) {
      return;
    }

    let clickedIndex = null;
    this.charts.forEach(chart => {
      const event = chart.pointer.normalize(e);
      const isInsidePlot = chart.isInsidePlot(
        event.chartX - chart.plotLeft,
        event.chartY - chart.plotTop
      );

      if (!isInsidePlot) {
        return;
      }

      const point = chart.series[0] && chart.series[0].searchPoint(event, true);
      if (point) {
        clickedIndex = point.index;
      }
    });

    if (clickedIndex !== null) {
      this.props.onPointClick(clickedIndex);
    }
  }

  handleChartLeaveListener() {
    this.props.onPointHover(null);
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
      tooltipPointFormatter: function() {
        let tooltip = `<span class='chart-tooltip-time'>${formatAirtime(this.x)}</span><br/>` +
          `<span>${this.y} ${pilotAltUnit}</span>`;

        const elevation = terrainProfileService.getElevationAt(terrainProfile, this.x);
        if (elevation !== null) {
          const terrain = Altitude.getAltitudeInGivenUnits(elevation, pilotAltUnitName);
          tooltip += `<br/><span>${Math.max(0, Math.round(this.y - terrain))} ${pilotAltUnit} AGL</span>`;
        }

        return tooltip;
      },
      minYAxis: this.props.minAltitude,
      series: terrainSeries ? [altitudeSeries, terrainSeries] : [ altitudeSeries ]
    };

    const liftChartConfig = {
      type: 'lift',
      renderTo: 'lift-chart',
      title: 'Lift',
      tooltipPointFormatter: function() {
        return `<span class='chart-tooltip-time'>${formatAirtime(this.x)}</span><br/>` +
          `<span>${this.y} ${pilotAltVelocityUnit}</span>`;
      },
      series: chartService.getLiftSeries(this.props.flightPoints, pilotAltVelocityUnit)
    };

    const launchDistChartConfig = {
      type: 'distance',
      renderTo: 'launch-distance-chart',
      title: 'Distance from launch',
      tooltipPointFormatter: function() {
        return `<span class='chart-tooltip-time'>${formatAirtime(this.x)}</span><br/>` +
          `<span>${this.y.toFixed(3)} ${pilotDistanceUnit}</span>`;
      },
      series: chartService.getDistanceFromLaunchSeries(this.props.flightPoints, pilotDistanceUnit)
    };

    const glideRatioChartConfig = {
      type: 'glide',
      renderTo: 'glide-ratio-chart',
      title: 'Glide ratio to landing spot',
      tooltipPointFormatter: function() {
        const value = this.y ? `<span>1 / ${Math.round(this.y)}</span>` : '<span>0</span>';
        return `<span class='chart-tooltip-time'>${formatAirtime(this.x)}</span><br/>${value}`;
      },
      yAxisLabels: {
        formatter: function() {
          return this.value ? `1/${Math.round(this.value)}` : '0';
        }
      },
      series: chartService.getGlideRatioSeries(this.props.flightPoints)
    };

    return [
      altChartConfig,
      liftChartConfig,
      launchDistChartConfig,
      glideRatioChartConfig
    ];
  }

  recreateCharts() {
    if (!this.props.flightPoints || !this.props.flightPoints.length) {
      return;
    }

    if (this.charts) {
      this.charts.forEach(chart => chart.destroy());
      this.charts = null;
    }

    this.createCharts();

    this.charts.forEach(chartInstance => {
      chartInstance.pointer.reset = function() {
        return undefined;
      };
    });

    this.highlightPoint(this.props.highlightedIndex);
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
    const bands = (this.props.thermals || [])
      .map((thermal, index) => this.getThermalBand(thermal, index, false))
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
        align: 'left',
        x: 3,
        y: 12,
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

  updateTowBand() {
    if (!this.charts) {
      return;
    }

    const band = this.getTowBand();

    this.charts.forEach(chart => {
      const xAxis = chart.xAxis && chart.xAxis[0];
      if (!xAxis) {
        return;
      }

      xAxis.removePlotBand('koi-tow');
      if (band) {
        xAxis.addPlotBand(band);
      }
    });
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
          align: 'left',
          x: 3,
          y: 12,
          style: {
            color,
            fontSize: '11px',
            fontWeight: 'bold'
          }
        }
      };
    }).filter(line => line);
  }

  updateXcPlotLines() {
    if (!this.charts) {
      return;
    }

    const lines = this.getXcRoutePlotLines();

    this.charts.forEach(chart => {
      const xAxis = chart.xAxis && chart.xAxis[0];
      if (!xAxis) {
        return;
      }

      (xAxis.plotLinesAndBands || [])
        .filter(line => line.id && line.id.indexOf('koi-xc-') === 0)
        .forEach(line => xAxis.removePlotLine(line.id));

      lines.forEach(line => xAxis.addPlotLine(line));
    });
  }

  getSelectedThermalBand() {
    const thermals = this.props.thermals || [];
    const thermal = thermals[this.props.selectedThermalIndex];

    if (!thermal) {
      return null;
    }

    return this.getThermalBand(thermal, this.props.selectedThermalIndex, true);
  }

  updateSelectedThermalBand() {
    if (!this.charts) {
      return;
    }

    const selectedBand = this.getSelectedThermalBand();

    this.charts.forEach(chart => {
      const xAxis = chart.xAxis && chart.xAxis[0];
      if (!xAxis) {
        return;
      }

      xAxis.removePlotBand('koi-selected-thermal');
      if (selectedBand) {
        xAxis.addPlotBand(selectedBand);
      }
    });
  }

  createCharts() {
    const minAirtime = this.props.flightPoints[0].airtimeInSeconds;
    const maxAirtime = this.props.flightPoints[this.props.flightPoints.length - 1].airtimeInSeconds;
    const chartTypes = this.getChartTypes();

    this.charts = this
      .getChartConfigs()
      .filter(config => chartTypes.includes(config.type))
      .map(config => this.createChartInstance(config, minAirtime, maxAirtime));
  }

  createChartInstance(config, minAirtime, maxAirtime) {
    return Highcharts.chart({
      chart: {
        renderTo: config.renderTo,
        type: 'line',
        marginLeft: 60, // Keep all charts left aligned
        spacingTop: 30,
        spacingBottom: 20
      },
      plotOptions: {
        area: {
          lineWidth: 1,
          marker: { enabled: false },
          states: {
            hover: { lineWidth: 1 }
          }
        },
        line: {
          lineWidth: 2,
          marker: { enabled: false },
          states: {
            hover: { lineWidth: 2 }
          }
        },
        series: {
          turboThreshold: 0
        }
      },
      title: {
        text: config.title,
        align: 'left',
        margin: 0,
        x: 50,
        y: 10
      },
      tooltip: {
        positioner: function() {
          return {
            x: this.chart.chartWidth - this.label.width, // right aligned
            y: 15 // align to title
          };
        },
        borderWidth: 0,
        backgroundColor: 'none',
        pointFormatter: config.tooltipPointFormatter,
        headerFormat: '',
        shadow: false,
        style: {
          fontSize: '18px'
        }
      },
      xAxis: {
        crosshair: true,
        labels: {
          formatter: function() {
            if (this.value === 0) {
              return '0';
            }
            if (maxAirtime < 5 * 60) {
              const min = Math.floor(this.value / 60);
              const sec = this.value % 60;
              return `${min}:${sec} min`;
            }

            const hour = Math.floor(this.value / 3600);
            const isRoundHour = (this.value % 3600) === 0;

            if (isRoundHour) {
              return `<b>${hour} h</b>`;
            }

            const min = Math.floor((this.value - hour * 3600) / 60);
            return `${min} min`;
          }
        },
        min: minAirtime,
        max: maxAirtime,
        plotBands: this.getPlotBands(),
        plotLines: this.getXcRoutePlotLines(),
        tickInterval: this.getTickInterval(maxAirtime)
      },
      yAxis: {
        labels: config.yAxisLabels || {},
        min: config.minYAxis,
        startOnTick: false,
        title: { text: null }
      },
      legend: { enabled: false },
      credits: { enabled: false },
      series: Array.isArray(config.series) ? config.series : [ config.series ]
    });
  }

  highlightPoint(index) {
    if (!this.charts) {
      return;
    }

    const points = this.props.flightPoints || [];
    const point = (index !== null && index !== undefined) ? points[index] : null;

    this.charts.forEach(chart => {
      const xAxis = chart.xAxis && chart.xAxis[0];
      if (!xAxis) {
        return;
      }

      xAxis.removePlotLine('koi-selected');
      if (point) {
        xAxis.addPlotLine({
          id: 'koi-selected',
          value: point.airtimeInSeconds,
          color: '#1F95C7',
          width: 2,
          zIndex: 4
        });
      }
    });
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
      <div id='charts-container'>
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
