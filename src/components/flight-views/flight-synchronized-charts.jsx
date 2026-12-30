import React from 'react';
import { arrayOf, func, number, object, shape, string } from 'prop-types';
import Altitude from '../../utils/altitude';
import chartService from '../../services/chart-service';
import Distance from '../../utils/distance';
import echarts, { getChartRenderer } from '../../utils/echarts';
import terrainProfileService from '../../services/terrain-profile-service';
import uiStateService from '../../services/ui-state-service';

require('./flight-synchronized-charts.less');


const ZOOM_Y_PADDING_RATIO = 0.08;
const ZOOM_FULL_RANGE_EPSILON = 0.5;
const ZOOM_TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
const ZOOM_DRAG_THRESHOLD_PX = 3;
const WHEEL_ZOOM_SENSITIVITY = 0.002;
const WHEEL_LINE_DELTA = 40;
const WHEEL_PAGE_DELTA = 800;
const CHART_TOOLBAR_TOP_SETTING = 'flightChartsToolbarTop';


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
    this.zoomRange = null;
    this.zoomSyncDepth = 0;
    this.lastEmittedZoomRangeKey = 'full';
    this.pendingWheelZoom = null;
    this.wheelZoomFrame = null;
    this.state = {
      isZoomed: false,
      isSliderRowTop: Boolean(uiStateService.getSetting(CHART_TOOLBAR_TOP_SETTING, false))
    };

    this.setContainerRef = this.setContainerRef.bind(this);
    this.handleWindowResize = this.handleWindowResize.bind(this);
    this.handleContainerMouseLeave = this.handleContainerMouseLeave.bind(this);
    this.handleDocumentWheel = this.handleDocumentWheel.bind(this);
    this.handleResetZoom = this.resetZoom.bind(this);
    this.toggleToolbarPosition = this.toggleToolbarPosition.bind(this);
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
    document.addEventListener('wheel', this.handleDocumentWheel, { passive: false, capture: true });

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

    if (prevProps.selectedThermalIndex !== this.props.selectedThermalIndex) {
      this.zoomToSelectedThermal();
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
    document.removeEventListener('wheel', this.handleDocumentWheel, { capture: true });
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
    this.cancelPendingWheelZoom();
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

  handleDocumentWheel(event) {
    if (!event || !this.container) {
      return;
    }
    const target = event.target;
    if (!target || typeof this.container.contains !== 'function' ||
      !this.container.contains(target)
    ) {
      return;
    }
    const overChart = this.chartEntries.some(entry => (
      entry.element && entry.element.contains && entry.element.contains(target)
    ));
    if (!overChart) {
      return;
    }
    if (event.shiftKey) {
      if (event.preventDefault) {
        event.preventDefault();
      }
      return;
    }
    if (event.stopPropagation) {
      event.stopPropagation();
    }
  }

  handleZrMouseDown(event, entry) {
    entry.isPointerDown = true;
    entry.isDragging = false;
    entry.suppressClick = false;
    entry.pointerStart = { x: event.offsetX, y: event.offsetY };
  }

  handleZrMouseMove(event, entry) {
    if (entry.isPointerDown) {
      if (!entry.isDragging && entry.pointerStart &&
        (Math.abs(event.offsetX - entry.pointerStart.x) > ZOOM_DRAG_THRESHOLD_PX ||
          Math.abs(event.offsetY - entry.pointerStart.y) > ZOOM_DRAG_THRESHOLD_PX)
      ) {
        entry.isDragging = true;
      }
      return;
    }
    const index = this.getPointIndexAtEvent(event, entry);
    if (index === null) {
      return;
    }
    this.queuePointHover(index);
  }

  handleZrMouseUp(entry) {
    if (!entry.isPointerDown) {
      return;
    }
    const wasDragging = entry.isDragging;
    entry.isPointerDown = false;
    entry.isDragging = false;
    entry.pointerStart = null;
    if (wasDragging) {
      entry.suppressClick = true;
      setTimeout(() => {
        entry.suppressClick = false;
      }, 0);
    }
  }

  handleZrClick(event, entry) {
    if (entry.suppressClick) {
      return;
    }
    const index = this.getPointIndexAtEvent(event, entry);
    if (index !== null && this.props.onPointClick) {
      this.props.onPointClick(index);
    }
  }

  handleZrDoubleClick() {
    this.resetZoom();
  }

  handleChartDataZoom(entry) {
    if (this.zoomSyncDepth > 0) {
      return;
    }
    const range = this.getChartZoomRange(entry.chart);
    this.applyZoomRange(range, entry);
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
      const chart = echarts.init(element, null, { renderer: getChartRenderer() });
      const entry = { chart, type: config.type, element, config };
      const zr = chart.getZr();
      zr.on('mousemove', event => this.handleZrMouseMove(event, entry));
      zr.on('mousedown', event => this.handleZrMouseDown(event, entry));
      zr.on('mouseup', () => this.handleZrMouseUp(entry));
      zr.on('globalout', () => this.handleZrMouseUp(entry));
      zr.on('click', event => this.handleZrClick(event, entry));
      zr.on('dblclick', () => this.handleZrDoubleClick());
      chart.on('datazoom', () => this.handleChartDataZoom(entry));
      entry.wheelHandler = event => this.zoomChartWithWheel(event, entry);
      // Capture phase keeps ECharts from swallowing wheel events with its own
      // dataZoom controller, while leaving plain wheel scrolling to the page.
      element.addEventListener('wheel', entry.wheelHandler, { passive: false, capture: true });
      entry.chart.setOption(
        this.buildChartOption(config, minAirtime, maxAirtime),
        { notMerge: true }
      );
      this.chartEntries.push(entry);
    });

    this.createOverviewChart(minAirtime, maxAirtime);
  }

  createOverviewChart(minAirtime, maxAirtime) {
    const element = this.container
      ? this.container.querySelector('#chart-overview-slider')
      : document.getElementById('chart-overview-slider');
    if (!element) {
      return;
    }
    const chart = echarts.init(element, null, { renderer: getChartRenderer() });
    const entry = {
      chart,
      type: 'overview',
      element,
      isOverview: true
    };
    chart.on('datazoom', () => this.handleChartDataZoom(entry));
    entry.wheelHandler = event => this.zoomChartWithWheel(event, entry);
    element.addEventListener('wheel', entry.wheelHandler, { passive: false, capture: true });
    const altitudeSeries = chartService.getAltitudeSeries(this.props.flightPoints);
    entry.chart.setOption(
      this.buildOverviewOption(minAirtime, maxAirtime, toSeriesData(altitudeSeries)),
      { notMerge: true }
    );
    this.chartEntries.push(entry);
  }

  buildOverviewOption(minAirtime, maxAirtime, altitudeData) {
    const data = altitudeData && altitudeData.length
      ? altitudeData
      : [[minAirtime, 0], [maxAirtime, 0]];

    return {
      animation: false,
      grid: { left: 0, right: 0, top: 0, bottom: 0 },
      xAxis: { type: 'value', min: minAirtime, max: maxAirtime, show: false },
      yAxis: { type: 'value', show: false },
      dataZoom: [ {
        type: 'slider',
        xAxisIndex: 0,
        filterMode: 'none',
        left: 0,
        right: 0,
        top: 2,
        height: 18,
        showDetail: false,
        borderColor: 'rgba(0, 0, 0, 0.12)',
        backgroundColor: 'rgba(0, 0, 0, 0.03)',
        fillerColor: 'rgba(31, 149, 199, 0.14)',
        handleStyle: { color: '#1F95C7', borderColor: '#1F95C7' },
        moveHandleStyle: { color: '#1F95C7' },
        dataBackground: {
          lineStyle: { color: '#8d7f72', opacity: 0.7, width: 1 },
          areaStyle: { color: 'rgba(141, 127, 114, 0.2)' }
        },
        selectedDataBackground: {
          lineStyle: { color: '#1F95C7', opacity: 0.8, width: 1 },
          areaStyle: { color: 'rgba(31, 149, 199, 0.16)' }
        }
      } ],
      series: [ {
        type: 'line',
        data,
        showSymbol: false,
        silent: true,
        lineStyle: { opacity: 0 },
        itemStyle: { opacity: 0 }
      } ]
    };
  }

  normalizeWheelDelta(event, delta) {
    const mode = event.deltaMode || 0;
    if (mode === 1) {
      return delta * WHEEL_LINE_DELTA;
    }
    if (mode === 2) {
      return delta * WHEEL_PAGE_DELTA;
    }
    return delta;
  }

  zoomChartWithWheel(event, entry) {
    if (!event) {
      return;
    }
    if (!event.shiftKey) {
      if (event.stopPropagation) {
        event.stopPropagation();
      }
      return;
    }
    if (event.preventDefault) {
      event.preventDefault();
    }
    if (event.stopPropagation) {
      event.stopPropagation();
    }
    const deltaX = Number(event.deltaX) || 0;
    const deltaY = Number(event.deltaY) || 0;
    const rawDelta = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX;
    const delta = this.normalizeWheelDelta(event, rawDelta);
    if (!delta || !entry || !entry.chart) {
      return;
    }
    const full = this.getFullAirtimeRange();
    if (!full) {
      return;
    }
    const current = this.zoomRange || { startValue: full.min, endValue: full.max };
    const anchorFraction = this.getWheelAnchorFraction(event, entry, current);
    if (!this.pendingWheelZoom) {
      this.pendingWheelZoom = { delta: 0, anchorFraction };
    }
    this.pendingWheelZoom.delta += delta;
    this.pendingWheelZoom.anchorFraction = anchorFraction;
    if (this.wheelZoomFrame) {
      return;
    }
    const flush = () => {
      this.wheelZoomFrame = null;
      this.flushWheelZoom();
    };
    this.wheelZoomFrame = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(flush)
      : setTimeout(flush, 16);
  }

  getWheelAnchorFraction(event, entry, range) {
    try {
      const startPixel = entry.chart.convertToPixel({ xAxisIndex: 0 }, range.startValue);
      const endPixel = entry.chart.convertToPixel({ xAxisIndex: 0 }, range.endValue);
      if (Number.isFinite(startPixel) && Number.isFinite(endPixel) && endPixel > startPixel) {
        return Math.max(0, Math.min(1, (event.offsetX - startPixel) / (endPixel - startPixel)));
      }
    } catch (error) {
      // Keep the middle of the window as the anchor when the chart is not measurable.
    }
    return 0.5;
  }

  clearWheelZoomFrame() {
    if (!this.wheelZoomFrame) {
      return;
    }
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.wheelZoomFrame);
    } else {
      clearTimeout(this.wheelZoomFrame);
    }
    this.wheelZoomFrame = null;
  }

  cancelPendingWheelZoom() {
    this.clearWheelZoomFrame();
    this.pendingWheelZoom = null;
  }

  flushWheelZoom() {
    this.clearWheelZoomFrame();
    const pending = this.pendingWheelZoom;
    this.pendingWheelZoom = null;
    if (!pending || !pending.delta) {
      return;
    }
    const full = this.getFullAirtimeRange();
    if (!full) {
      return;
    }
    const current = this.zoomRange || { startValue: full.min, endValue: full.max };
    const span = current.endValue - current.startValue;
    if (span <= 0) {
      return;
    }
    const clampedDelta = Math.max(-500, Math.min(500, pending.delta));
    const factor = Math.exp(clampedDelta * WHEEL_ZOOM_SENSITIVITY);
    const minSpan = Math.min(5, full.max - full.min);
    const nextSpan = Math.max(minSpan, Math.min(full.max - full.min, span * factor));
    const anchor = current.startValue + (span * pending.anchorFraction);
    let nextStart = anchor - ((anchor - current.startValue) * (nextSpan / span));
    let nextEnd = nextStart + nextSpan;
    if (nextStart < full.min) {
      nextStart = full.min;
      nextEnd = Math.min(full.max, nextStart + nextSpan);
    }
    if (nextEnd > full.max) {
      nextEnd = full.max;
      nextStart = Math.max(full.min, nextEnd - nextSpan);
    }
    this.applyZoomRange({ startValue: nextStart, endValue: nextEnd });
  }

  getFullAirtimeRange() {
    const points = this.props.flightPoints;
    if (!points || !points.length) {
      return null;
    }
    const min = Number(points[0].airtimeInSeconds);
    const max = Number(points[points.length - 1].airtimeInSeconds);
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
      return null;
    }
    return { min, max };
  }

  normalizeZoomRange(range) {
    const full = this.getFullAirtimeRange();
    if (!range || !full) {
      return null;
    }
    let startValue = Number(range.startValue);
    let endValue = Number(range.endValue);
    if (!Number.isFinite(startValue) || !Number.isFinite(endValue)) {
      return null;
    }
    if (endValue < startValue) {
      const swap = startValue;
      startValue = endValue;
      endValue = swap;
    }
    startValue = Math.max(full.min, startValue);
    endValue = Math.min(full.max, endValue);
    if (endValue - startValue <= 0) {
      return null;
    }
    if (startValue <= full.min + ZOOM_FULL_RANGE_EPSILON &&
      endValue >= full.max - ZOOM_FULL_RANGE_EPSILON
    ) {
      return null;
    }
    return { startValue, endValue };
  }

  getChartZoomRange(chart) {
    if (!chart) {
      return null;
    }
    try {
      const model = chart.getModel && chart.getModel();
      const xAxisModel = model && model.getComponent && model.getComponent('xAxis', 0);
      const scale = xAxisModel && xAxisModel.axis && xAxisModel.axis.scale;
      if (!scale || typeof scale.getExtent !== 'function') {
        return null;
      }
      const extent = scale.getExtent();
      if (!extent || extent.length < 2) {
        return null;
      }
      return this.normalizeZoomRange({ startValue: extent[0], endValue: extent[1] });
    } catch (error) {
      return null;
    }
  }

  getZoomPointRange(range) {
    if (!range || !this.props.flightPoints || !this.props.flightPoints.length) {
      return null;
    }
    const startIndex = findNearestTimeIndex(this.props.flightPoints, range.startValue);
    const endIndex = findNearestTimeIndex(this.props.flightPoints, range.endValue);
    if (startIndex === null || endIndex === null) {
      return null;
    }
    return {
      startIndex: Math.min(startIndex, endIndex),
      endIndex: Math.max(startIndex, endIndex)
    };
  }

  emitZoomRange(range) {
    const pointRange = this.getZoomPointRange(range);
    const key = pointRange ? `${pointRange.startIndex}:${pointRange.endIndex}` : 'full';
    if (key === this.lastEmittedZoomRangeKey) {
      return;
    }
    this.lastEmittedZoomRangeKey = key;
    if (this.props.onZoomRangeChange) {
      this.props.onZoomRangeChange(pointRange);
    }
  }

  updateZoomState() {
    const isZoomed = Boolean(this.zoomRange);
    if (this.state.isZoomed !== isZoomed) {
      this.setState({ isZoomed });
    }
  }

  applyZoomRange(range, sourceEntry = null) {
    const normalized = this.normalizeZoomRange(range);
    const full = this.getFullAirtimeRange();
    const targetRange = normalized || (full ? { startValue: full.min, endValue: full.max } : null);
    this.zoomRange = normalized;
    this.zoomSyncDepth++;
    try {
      this.chartEntries.forEach(entry => {
        if (entry === sourceEntry && entry.isOverview) {
          return;
        }
        const option = {};
        if (targetRange && entry !== sourceEntry) {
          option.dataZoom = [ {
            startValue: targetRange.startValue,
            endValue: targetRange.endValue
          } ];
        }
        if (!entry.isOverview) {
          Object.assign(option, this.buildDynamicAxisOption(entry, normalized));
        }
        entry.chart.setOption(option);
      });
    } finally {
      this.zoomSyncDepth--;
    }
    this.updateZoomState();
    this.emitZoomRange(normalized);
  }

  resetZoom() {
    if (!this.zoomRange) {
      return;
    }
    this.applyZoomRange(null);
  }

  zoomToSelectedThermal() {
    const thermals = this.props.thermals || [];
    const index = this.props.selectedThermalIndex;
    const thermal = (index !== null && index !== undefined) ? thermals[index] : null;
    const points = this.props.flightPoints || [];
    const startPoint = thermal ? points[thermal.startIndex] : null;
    const endPoint = thermal ? points[thermal.endIndex] : null;

    if (!startPoint || !endPoint) {
      this.resetZoom();
      return;
    }

    this.applyZoomRange({
      startValue: startPoint.airtimeInSeconds,
      endValue: endPoint.airtimeInSeconds
    });
  }

  toggleToolbarPosition() {
    this.setState(previousState => {
      const isSliderRowTop = !previousState.isSliderRowTop;
      uiStateService.setSetting(CHART_TOOLBAR_TOP_SETTING, isSliderRowTop);
      return { isSliderRowTop };
    });
  }

  recreateCharts() {
    this.cancelPendingWheelZoom();
    this.disposeCharts();
    this.hideTooltips();
    this.lastHoveredIndex = null;
    this.zoomRange = null;
    this.updateZoomState();
    this.emitZoomRange(null);
    if (!this.props.flightPoints || !this.props.flightPoints.length) {
      return;
    }
    this.createCharts();
    this.updateOverlays();
  }

  disposeCharts() {
    this.chartEntries.forEach(entry => {
      if (entry.element && entry.wheelHandler) {
        entry.element.removeEventListener('wheel', entry.wheelHandler, { capture: true });
      }
      entry.chart.dispose();
    });
    this.chartEntries = [];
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

  getVisibleYRange(config, zoomRange) {
    if (!config || !zoomRange) {
      return null;
    }
    let min = null;
    let max = null;
    (config.series || []).forEach(series => {
      const data = toSeriesData(series);
      data.forEach(point => {
        const x = Number(point[0]);
        const y = Number(point[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          return;
        }
        if (x < zoomRange.startValue || x > zoomRange.endValue) {
          return;
        }
        if (min === null || y < min) {
          min = y;
        }
        if (max === null || y > max) {
          max = y;
        }
      });
    });
    if (min === null || max === null) {
      return null;
    }
    const span = max - min;
    const padding = span > 0
      ? span * ZOOM_Y_PADDING_RATIO
      : Math.max(1, Math.abs(max) * 0.05);
    let minValue = min - padding;
    const maxValue = max + padding;
    if (min >= 0 && minValue < 0) {
      minValue = 0;
    }
    return { min: minValue, max: maxValue };
  }

  getZoomTickInterval(span) {
    if (!Number.isFinite(span) || span <= 0) {
      return 60;
    }
    const target = span / 6;
    const match = ZOOM_TICK_STEPS.find(step => step >= target);
    return match || Math.ceil(target / 3600) * 3600;
  }

  buildDynamicAxisOption(entry, zoomRange) {
    const config = entry.config;
    const full = this.getFullAirtimeRange();
    const fullMax = full ? full.max : 0;
    const yRange = zoomRange ? this.getVisibleYRange(config, zoomRange) : null;
    const baseYMin = config && config.minYAxis !== undefined && config.minYAxis !== null
      ? config.minYAxis
      : null;
    const yAxis = yRange
      ? { min: yRange.min, max: yRange.max }
      : { min: baseYMin, max: null };
    let xAxis;
    if (zoomRange) {
      const span = zoomRange.endValue - zoomRange.startValue;
      xAxis = {
        interval: this.getZoomTickInterval(span),
        axisLabel: { formatter: value => this.formatAirtime(value) }
      };
    } else {
      xAxis = {
        interval: this.getTickInterval(fullMax),
        axisLabel: { formatter: value => this.formatXAxisLabel(value, fullMax) }
      };
    }
    return { xAxis, yAxis };
  }

  formatYAxisLabel(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return '';
    }
    const rounded = Math.round(numeric * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  buildChartOption(config, minAirtime, maxAirtime) {
    const series = this.buildSeries(config.series, config);
    const yAxisOptions = {
      type: 'value',
      min: config.minYAxis,
      splitLine: { lineStyle: { color: '#eee' } },
      axisLabel: config.type === 'glide'
        ? {
          color: '#666',
          align: 'right',
          formatter: function(value) {
            return value ? `1/${Math.round(value)}` : '0';
          }
        }
        : {
          color: '#666',
          align: 'right',
          formatter: value => this.formatYAxisLabel(value)
        }
    };
    const dataZoom = [
      {
        type: 'inside',
        xAxisIndex: 0,
        filterMode: 'none',
        zoomOnMouseWheel: false,
        moveOnMouseMove: true,
        moveOnMouseWheel: false
      }
    ];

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
      dataZoom,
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

    if (altitudeEntry.config) {
      const mainSeries = (altitudeEntry.config.series || [])
        .filter(configSeries => !configSeries || configSeries.name !== 'Terrain');
      altitudeEntry.config.series = terrainSeries ? mainSeries.concat([ terrainSeries ]) : mainSeries;
    }
    if (this.zoomRange) {
      altitudeEntry.chart.setOption(this.buildDynamicAxisOption(altitudeEntry, this.zoomRange));
    }
  }

  updateOverlays() {
    const markArea = this.getMarkAreaOption();
    const markLine = this.getMarkLineOption();
    this.chartEntries.forEach(entry => {
      if (entry.isOverview) {
        return;
      }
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

  renderChartToolbar() {
    const isSliderRowTop = this.state.isSliderRowTop;
    const moveTitle = isSliderRowTop
      ? 'Move slider below charts'
      : 'Move slider above charts';

    return (
      <div className={'chart-toolbar ' + (isSliderRowTop ? 'x-top' : 'x-bottom')}>
        <div id='chart-overview-slider' className='chart-overview-slider'/>
        <button
          type='button'
          className='chart-toolbar-button chart-reset-zoom'
          title='Reset zoom'
          aria-label='Reset zoom'
          disabled={!this.state.isZoomed}
          onClick={this.handleResetZoom}
        >
          <img src='/static/icons/chart-reset-zoom.svg' alt=''/>
        </button>
        <button
          type='button'
          className='chart-toolbar-button chart-row-swap'
          title={moveTitle}
          aria-label={moveTitle}
          aria-pressed={isSliderRowTop}
          onClick={this.toggleToolbarPosition}
        >
          <img src='/static/icons/chart-row-swap.svg' alt=''/>
        </button>
      </div>
    );
  }

  render() {
    if (!this.props.flightPoints || !this.props.flightPoints.length) {
      return null;
    }

    const chartTypes = this.getChartTypes();
    return (
      <div id='charts-container' ref={this.setContainerRef}>
        {this.renderChartToolbar()}
        {chartTypes.includes('altitude') && <div id='altitude-chart' className='chart'/>}
        {chartTypes.includes('lift') && <div id='lift-chart' className='chart'/>}
        {chartTypes.includes('distance') && <div id='launch-distance-chart' className='chart'/>}
        {chartTypes.includes('glide') && <div id='glide-ratio-chart' className='chart'/>}
      </div>
    );
  }
}


FlightSynchronizedCharts.defaultProps = {
  onZoomRangeChange: null,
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
  onZoomRangeChange: func,
  selectedThermalIndex: number,
  terrainProfile: object,
  thermals: arrayOf(object),
  towTime: number,
  xcRoute: arrayOf(object)
};
