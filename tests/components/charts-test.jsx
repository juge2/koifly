import React from 'react';
import { expect } from 'chai';
import Sinon from 'sinon';
import BubbleChart from '../../src/components/common/charts/buble-chart';
import FlightSynchronizedCharts from '../../src/components/flight-views/flight-synchronized-charts';
import HistogramChart from '../../src/components/common/charts/histogram-chart';
import PieChart from '../../src/components/common/charts/pie-chart';
import Altitude from '../../src/utils/altitude';
import Distance from '../../src/utils/distance';
import uiStateService from '../../src/services/ui-state-service';


describe('stats chart options', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('builds an ECharts pie chart with site click data', () => {
    const onClick = Sinon.spy();
    const chart = new PieChart({
      id: 'pie',
      width: 200,
      isAirtime: false,
      chartData: [
        {
          data: [
            { siteId: 5, name: 'Site', color: '#f00', y: 3, sliced: true }
          ]
        }
      ],
      onClick
    });
    const option = chart.buildOption();

    expect(option.series[0].type).to.equal('pie');
    expect(option.series[0].data[0].siteId).to.equal(5);
    expect(option.series[0].data[0].selected).to.equal(true);

    chart.handleChartClick({ data: option.series[0].data[0] });
    expect(onClick.calledOnceWithExactly(5)).to.equal(true);

    const tooltip = option.tooltip.formatter({
      name: 'Site',
      value: 3,
      percent: 75
    });
    expect(tooltip).to.contain('Site');
    expect(tooltip).to.contain('3');
    expect(tooltip).to.contain('75%');
  });


  it('formats pie tooltip values with a custom formatter', () => {
    const chart = new PieChart({
      id: 'pie',
      isAirtime: false,
      chartData: [
        { data: [ { siteId: 5, name: 'Site', color: '#f00', y: 3, sliced: false } ] }
      ],
      formatValue: value => `${value} units`,
      onClick: () => {}
    });
    const option = chart.buildOption();
    const tooltip = option.tooltip.formatter({
      name: 'Site',
      value: 3,
      percent: 75
    });
    expect(tooltip).to.contain('3 units');
    expect(tooltip).to.contain('75%');
  });

  it('builds stacked ECharts bars and reports the selected category', () => {
    const onClick = Sinon.spy();
    const chart = new HistogramChart({
      id: 'histogram',
      categories: [2025, 2026],
      canSelect: true,
      isAirtime: false,
      chartData: [
        { name: 'Site', color: '#f00', data: [2, 4] }
      ],
      onClick
    });
    const option = chart.buildOption();

    expect(option.series[0].type).to.equal('bar');
    expect(option.series[0].stack).to.equal('total');
    expect(option.xAxis.data).to.deep.equal([2025, 2026]);

    chart.handleChartClick({ dataIndex: 1 });
    expect(onClick.calledOnceWithExactly(2026)).to.equal(true);
  });

  it('hides zero sites and zero tooltip rows and marks the selected series', () => {
    const chart = new HistogramChart({
      id: 'histogram',
      categories: ['Jan', 'Feb'],
      canSelect: true,
      isAirtime: false,
      chartData: [
        { id: 1, name: 'Selected site', color: '#f00', selected: true, data: [2, 0] },
        { id: 2, name: 'Other site', color: '#0f0', selected: false, data: [0, 0] }
      ],
      onClick: () => {}
    });
    const option = chart.buildOption();

    expect(option.series).to.have.length(1);
    expect(option.series[0].name).to.equal('Selected site');
    expect(option.series[0].data[0].selected).to.equal(true);
    expect(option.series[0].data[1].selected).to.equal(false);

    const tooltip = option.tooltip.formatter([
      {
        dataIndex: 0,
        name: 'Jan',
        seriesId: 'site-1',
        seriesName: 'Selected site',
        value: 2
      },
      {
        dataIndex: 0,
        name: 'Jan',
        seriesId: 'site-2',
        seriesName: 'Zero site',
        value: 0
      }
    ]);
    expect(tooltip).to.contain('<strong>Selected site:');
    expect(tooltip).to.not.contain('Zero site');
    expect(tooltip).to.not.contain('(0%)');
  });

  it('orders tooltip series by chart position and bolds the hovered series', () => {
    const chart = new HistogramChart({
      id: 'histogram',
      categories: [ 'Jan' ],
      canSelect: true,
      isAirtime: false,
      chartData: [
        { id: 1, name: 'Bottom site', color: '#f00', data: [ 1 ] },
        { id: 2, name: 'Middle site', color: '#0f0', data: [ 2 ] },
        { id: 3, name: 'Top site', color: '#00f', data: [ 3 ] }
      ],
      onClick: () => {}
    });
    const option = chart.buildOption();
    expect(option.series.map(series => series.name)).to.deep.equal([
      'Top site', 'Middle site', 'Bottom site'
    ]);
    chart.handleChartMouseOver({ seriesId: 'site-2' });

    const tooltip = option.tooltip.formatter([
      { dataIndex: 0, name: 'Jan', seriesId: 'site-3', seriesName: 'Top site', value: 3 },
      { dataIndex: 0, name: 'Jan', seriesId: 'site-2', seriesName: 'Middle site', value: 2 },
      { dataIndex: 0, name: 'Jan', seriesId: 'site-1', seriesName: 'Bottom site', value: 1 }
    ]);

    // Biggest count (Top site) is the bottom chart segment and bottom
    // tooltip row; smallest is on top.
    expect(tooltip.indexOf('Bottom site')).to.be.below(tooltip.indexOf('Middle site'));
    expect(tooltip.indexOf('Middle site')).to.be.below(tooltip.indexOf('Top site'));
    expect(tooltip).to.contain('<strong>Middle site:');
    expect(tooltip).to.not.contain('<strong>Top site:');
    expect(tooltip).to.not.contain('<strong>Bottom site:');
  });


  it('formats stack tooltips and axis labels with custom formatters', () => {
    const chart = new HistogramChart({
      id: 'histogram',
      categories: [ 'Jan' ],
      canSelect: false,
      isAirtime: false,
      chartData: [
        { id: 1, name: 'Site', color: '#f00', data: [ 90 ] }
      ],
      formatValue: value => `${value} custom`,
      formatAxisValue: value => `axis ${value}`,
      onClick: () => {}
    });
    const option = chart.buildOption();

    expect(option.yAxis.axisLabel.formatter(90)).to.equal('axis 90');
    const tooltip = option.tooltip.formatter([
      { dataIndex: 0, name: 'Jan', seriesId: 'site-1', seriesName: 'Site', value: 90 }
    ]);
    expect(tooltip).to.contain('90 custom');
  });

  it('routes item clicks to onItemClick and empty column clicks to onBackgroundClick', () => {
    const onClick = Sinon.spy();
    const onItemClick = Sinon.spy();
    const onBackgroundClick = Sinon.spy();
    const chart = new HistogramChart({
      id: 'histogram',
      categories: ['Jan', 'Feb'],
      canSelect: true,
      chartData: [
        { id: '10', name: 'Alpha', color: '#f00', data: [1, 2] }
      ],
      onClick,
      onItemClick,
      onBackgroundClick
    });
    chart.categories = ['Jan', 'Feb'];

    const params = { componentType: 'series', dataIndex: 1, seriesName: 'Alpha' };
    chart.handleChartClick(params);
    expect(onItemClick.calledOnce).to.equal(true);
    expect(onItemClick.firstCall.args[0]).to.equal(params);
    expect(onItemClick.firstCall.args[1]).to.equal('Feb');
    expect(onClick.called).to.equal(false);

    chart.chart = {
      containPixel: () => true,
      convertFromPixel: () => [0, 1]
    };
    chart.handleZrClick({ zrX: 10, zrY: 10, target: null });
    expect(onBackgroundClick.calledOnceWithExactly('Jan', 0)).to.equal(true);

    chart.handleZrClick({ zrX: 10, zrY: 10, target: {} });
    expect(onBackgroundClick.callCount).to.equal(1);
  });

  it('ignores clicks on overlay line series for item filtering', () => {
    const onItemClick = Sinon.spy();
    const chart = new HistogramChart({
      id: 'histogram',
      categories: [ 'Jan' ],
      canSelect: true,
      chartData: [
        { id: '10', name: 'Alpha', color: '#f00', data: [ 1 ] }
      ],
      overlaySeries: [
        { aggregation: 'avg', label: 'Average', color: '#0f0', data: [ 1.5 ] }
      ],
      onItemClick,
      onClick: () => {}
    });
    chart.categories = [ 'Jan' ];
    chart.handleChartClick({
      componentType: 'series',
      dataIndex: 0,
      seriesId: 'overlay-avg',
      seriesName: 'Average'
    });
    expect(onItemClick.called).to.equal(false);
  });

  it('adds overlay line series on a right y axis range', () => {
    const chart = new HistogramChart({
      id: 'histogram',
      categories: ['Jan', 'Feb'],
      canSelect: true,
      chartData: [
        { id: '10', name: 'Alpha', color: '#f00', data: [1, 2] }
      ],
      overlaySeries: [
        { aggregation: 'avg', label: 'Average', color: '#0f0', data: [1.5, 2.5] },
        { aggregation: 'max', label: 'Max', color: '#00f', data: [3, null] }
      ],
      formatValue: value => `${value} unit`,
      onClick: () => {}
    });
    const option = chart.buildOption();

    expect(option.yAxis).to.have.lengthOf(2);
    expect(option.yAxis[1].position).to.equal('right');
    expect(option.series).to.have.lengthOf(3);
    expect(option.series[1].type).to.equal('line');
    expect(option.series[1].yAxisIndex).to.equal(1);
    expect(option.series[1].name).to.equal('Average');
    expect(option.series[1].data).to.deep.equal([1.5, 2.5]);
    expect(option.series[2].data).to.deep.equal([3, null]);

    const tooltip = option.tooltip.formatter([
      { dataIndex: 0, name: 'Jan', seriesId: 'site-10', seriesName: 'Alpha', seriesType: 'bar', value: 1 },
      { dataIndex: 0, name: 'Jan', seriesId: 'overlay-avg', seriesName: 'Average', seriesType: 'line', value: 1.5 }
    ]);
    expect(tooltip).to.contain('Alpha');
    expect(tooltip).to.contain('Average');
    expect(tooltip).to.contain('1.5 unit');
  });

  it('adds overlay line series to the bubble chart on a right y axis', () => {
    const chart = new BubbleChart({
      id: 'bubble',
      altitudeUnit: 'm',
      categories: ['Jan', 'Feb'],
      chartData: [
        {
          data: [
            {
              x: 0,
y: 1200,
z: 2,
name: 'Site',
color: '#f00',
              from: 1000,
to: 1400,
flightIds: [7, 8]
            }
          ]
        }
      ],
      overlaySeries: [
        { aggregation: 'avg', label: 'Average', color: '#0f0', data: [null, 1100] }
      ],
      onClick: () => {}
    });
    const option = chart.buildOption();

    expect(option.yAxis).to.have.lengthOf(2);
    expect(option.yAxis[1].position).to.equal('right');
    expect(option.series).to.have.lengthOf(2);
    expect(option.series[1].type).to.equal('line');
    expect(option.series[1].yAxisIndex).to.equal(1);
    expect(option.series[1].data).to.deep.equal([null, 1100]);
  });

  it('resizes an initialized chart and reuses an initialized chart element', () => {
    const chart = new HistogramChart({
      id: 'histogram',
      categories: [],
      chartData: [],
      onClick: () => {}
    });
    chart.chart = { resize: Sinon.spy() };
    chart.resize();
    expect(chart.chart.resize.calledOnce).to.equal(true);
  });

  it('uses flight count ordering for airtime bars as well', () => {
    const chart = new HistogramChart({
      id: 'histogram',
      categories: [ 'Jan' ],
      canSelect: true,
      isAirtime: true,
      chartData: [
        { id: 1, name: 'Short flights', color: '#f00', data: [ 1000 ], sortCount: 1 },
        { id: 2, name: 'Many flights', color: '#0f0', data: [ 200 ], sortCount: 10 }
      ],
      onClick: () => {}
    });
    const option = chart.buildOption();
    expect(option.series.map(series => series.name)).to.deep.equal([
      'Many flights', 'Short flights'
    ]);
  });

  it('builds an ECharts scatter chart and reports the clicked flight ids', () => {
    const onClick = Sinon.spy();
    const chart = new BubbleChart({
      id: 'bubble',
      altitudeUnit: 'm',
      categories: [ 'Jan' ],
      chartData: [
        {
          data: [
            {
              x: 0,
              y: 1200,
              z: 2,
              name: 'Site',
              color: '#f00',
              from: 1000,
              to: 1400,
              flightIds: [7, 8]
            }
          ]
        }
      ],
      onClick
    });
    const option = chart.buildOption();

    expect(option.series[0].type).to.equal('scatter');
    expect(option.series[0].data[0].value).to.deep.equal([0, 1200, 2]);

    chart.handleChartClick({ data: option.series[0].data[0] });
    expect(onClick.calledOnceWithExactly([7, 8])).to.equal(true);
  });
});


describe('flight synchronized chart options', () => {
  afterEach(() => {
    Sinon.restore();
  });

  const flightPoints = [
    { airtimeInSeconds: 0, altInPilotUnit: 1000, altitude: 1000, lat: 45, lng: 10 },
    { airtimeInSeconds: 60, altInPilotUnit: 1050, altitude: 1050, lat: 45.001, lng: 10.001 }
  ];

  it('builds ECharts line series with thermal, tow and XC overlays', () => {
    Sinon.stub(Altitude, 'getUserAltitudeUnit').returns('meters');
    Sinon.stub(Altitude, 'getUserAltitudeUnitShort').returns('m');
    Sinon.stub(Altitude, 'getUserVelocityUnit').returns('m/s');
    Sinon.stub(Distance, 'getUserDistanceUnitShort').returns('km');
    Sinon.stub(Altitude, 'getAltitudeInGivenUnits').callsFake(value => value);
    Sinon.stub(Distance, 'getDistance').returns(1000);
    Sinon.stub(Distance, 'getDistanceInGivenUnits').returns(1);

    const chart = new FlightSynchronizedCharts({
      flightPoints,
      highlightedIndex: 1,
      selectedThermalIndex: 0,
      thermals: [ { startIndex: 0, endIndex: 1 } ],
      towTime: 30,
      xcRoute: [{ index: 0, role: 'start', label: 'Start' }, { index: 1, role: 'finish', label: 'Finish' }],
      terrainProfile: null,
      onPointHover: () => {}
    });
    const configs = chart.getChartConfigs();
    const altitudeOption = chart.buildChartOption(configs[0], 0, 60);
    const glideOption = chart.buildChartOption(configs[3], 0, 60);

    expect(configs.map(config => config.type)).to.deep.equal([
      'altitude', 'lift', 'distance', 'glide'
    ]);
    expect(altitudeOption.series[0].type).to.equal('line');
    expect(altitudeOption.series[0].markArea.data).to.have.length(2);
    expect(altitudeOption.series[0].markLine.data.length).to.be.at.least(3);
    expect(altitudeOption.dataZoom.map(zoom => zoom.type)).to.deep.equal([ 'inside' ]);
    expect(altitudeOption.dataZoom[0].filterMode).to.equal('none');
    expect(altitudeOption.dataZoom[0].zoomOnMouseWheel).to.equal(false);
    expect(altitudeOption.dataZoom[0].moveOnMouseMove).to.equal(true);
    expect(altitudeOption.grid.bottom).to.equal(32);
    expect(altitudeOption.grid.left).to.equal(60);
    expect(glideOption.grid.left).to.equal(60);
    expect(altitudeOption.yAxis.axisLabel.formatter(1234.567)).to.equal('1234.6');
    expect(altitudeOption.yAxis.axisLabel.formatter(1200)).to.equal('1200');
    expect(glideOption.yAxis.axisLabel.formatter(38.2)).to.equal('1/38');
    expect(glideOption.yAxis.axisLabel.formatter(0)).to.equal('0');
    expect(chart.formatYAxisLabel(-1.26)).to.equal('-1.3');
    expect(chart.formatYAxisLabel(0.04)).to.equal('0');
  });

  it('builds the overview slider option with altitude background', () => {
    const chart = new FlightSynchronizedCharts({
      flightPoints,
      onPointHover: () => {}
    });
    const data = [[0, 1000], [60, 1050]];
    const option = chart.buildOverviewOption(0, 60, data);

    expect(option.xAxis.min).to.equal(0);
    expect(option.xAxis.max).to.equal(60);
    expect(option.dataZoom).to.have.length(1);
    expect(option.dataZoom[0].type).to.equal('slider');
    expect(option.dataZoom[0].filterMode).to.equal('none');
    expect(option.dataZoom[0].showDetail).to.equal(false);
    expect(option.series[0].data).to.deep.equal(data);
    expect(chart.buildOverviewOption(0, 60, []).series[0].data).to.deep.equal([[0, 0], [60, 0]]);
  });

  it('zooms with shift+wheel and leaves plain wheel scrolling alone', () => {
    const points = [0, 60, 120, 180, 240].map(seconds => ({
      airtimeInSeconds: seconds,
      altInPilotUnit: 1000 + seconds,
      altitude: 1000 + seconds,
      lat: 45,
      lng: 10
    }));
    const chart = new FlightSynchronizedCharts({
      flightPoints: points,
      onPointHover: () => {}
    });
    chart.zoomRange = { startValue: 60, endValue: 180 };
    chart.applyZoomRange = Sinon.spy();
    const entry = {
      chart: {
        convertToPixel: (finder, value) => value
      }
    };

    const plainEvent = {
      shiftKey: false,
      deltaY: -100,
      offsetX: 120,
      preventDefault: Sinon.spy(),
      stopPropagation: Sinon.spy()
    };
    chart.zoomChartWithWheel(plainEvent, entry);
    expect(plainEvent.preventDefault.called).to.equal(false);
    expect(plainEvent.stopPropagation.calledOnce).to.equal(true);
    expect(chart.applyZoomRange.called).to.equal(false);

    const shiftEvent = {
      shiftKey: true,
      deltaY: -100,
      deltaX: 0,
      offsetX: 120,
      preventDefault: Sinon.spy(),
      stopPropagation: Sinon.spy()
    };
    chart.zoomChartWithWheel(shiftEvent, entry);
    expect(shiftEvent.preventDefault.calledOnce).to.equal(true);
    expect(shiftEvent.stopPropagation.calledOnce).to.equal(true);
    expect(chart.applyZoomRange.called).to.equal(false);
    chart.flushWheelZoom();
    expect(chart.applyZoomRange.calledOnce).to.equal(true);
    const range = chart.applyZoomRange.firstCall.args[0];
    const factor = Math.exp(-100 * 0.002);
    expect(range.startValue).to.be.closeTo(120 - (60 * factor), 0.001);
    expect(range.endValue).to.be.closeTo(120 + (60 * factor), 0.001);

    chart.applyZoomRange.resetHistory();
    chart.zoomRange = { startValue: 60, endValue: 180 };
    const firefoxEvent = {
      shiftKey: true,
      deltaMode: 1,
      deltaY: -3,
      deltaX: 0,
      offsetX: 120,
      preventDefault: Sinon.spy(),
      stopPropagation: Sinon.spy()
    };
    chart.zoomChartWithWheel(firefoxEvent, entry);
    chart.flushWheelZoom();
    expect(chart.applyZoomRange.calledOnce).to.equal(true);
    const firefoxRange = chart.applyZoomRange.firstCall.args[0];
    const firefoxFactor = Math.exp(-120 * 0.002);
    expect(firefoxRange.startValue).to.be.closeTo(120 - (60 * firefoxFactor), 0.001);
    expect(firefoxRange.endValue).to.be.closeTo(120 + (60 * firefoxFactor), 0.001);

    const zeroEvent = {
      shiftKey: true,
      deltaY: 0,
      deltaX: 0,
      preventDefault: Sinon.spy(),
      stopPropagation: Sinon.spy()
    };
    chart.zoomChartWithWheel(zeroEvent, entry);
    expect(zeroEvent.preventDefault.calledOnce).to.equal(true);
    expect(zeroEvent.stopPropagation.calledOnce).to.equal(true);
  });

  it('prevents shift+wheel scrolling at the document capture phase over charts', () => {
    const chart = new FlightSynchronizedCharts({
      flightPoints,
      onPointHover: () => {}
    });
    const target = document.createElement('div');
    const chartElement = document.createElement('div');
    chartElement.appendChild(target);
    const container = document.createElement('div');
    container.appendChild(chartElement);
    chart.container = container;
    chart.chartEntries = [ { element: chartElement } ];

    const shiftEvent = {
      target,
      shiftKey: true,
      preventDefault: Sinon.spy(),
      stopPropagation: Sinon.spy()
    };
    chart.handleDocumentWheel(shiftEvent);
    expect(shiftEvent.preventDefault.calledOnce).to.equal(true);

    const plainEvent = {
      target,
      shiftKey: false,
      preventDefault: Sinon.spy(),
      stopPropagation: Sinon.spy()
    };
    chart.handleDocumentWheel(plainEvent);
    expect(plainEvent.preventDefault.called).to.equal(false);
    expect(plainEvent.stopPropagation.calledOnce).to.equal(true);

    const outsideEvent = {
      target: document.createElement('div'),
      shiftKey: true,
      preventDefault: Sinon.spy(),
      stopPropagation: Sinon.spy()
    };
    chart.handleDocumentWheel(outsideEvent);
    expect(outsideEvent.preventDefault.called).to.equal(false);
  });

  it('zooms the charts and overview slider to the selected thermal window', () => {
    const points = [0, 60, 120, 180, 240].map(seconds => ({
      airtimeInSeconds: seconds,
      altInPilotUnit: 1000 + seconds,
      altitude: 1000 + seconds,
      lat: 45,
      lng: 10
    }));
    const thermals = [ { startIndex: 1, endIndex: 3 } ];
    const chart = new FlightSynchronizedCharts({
      flightPoints: points,
      thermals,
      selectedThermalIndex: 0,
      onPointHover: () => {}
    });
    chart.updateOverlays = Sinon.spy();
    chart.applyZoomRange = Sinon.spy();
    const prevProps = { ...chart.props, selectedThermalIndex: null };

    chart.componentDidUpdate(prevProps);

    expect(chart.applyZoomRange.calledOnce).to.equal(true);
    expect(chart.applyZoomRange.firstCall.args).to.deep.equal([
      { startValue: 60, endValue: 180 }
    ]);
    expect(chart.updateOverlays.calledOnce).to.equal(true);

    chart.applyZoomRange.resetHistory();
    chart.zoomRange = { startValue: 60, endValue: 180 };
    chart.props = { ...chart.props, selectedThermalIndex: null };
    chart.componentDidUpdate({ ...prevProps, selectedThermalIndex: 0 });
    expect(chart.applyZoomRange.calledOnceWithExactly(null)).to.equal(true);
  });

  it('renders the chart toolbar with icon buttons and row swap', () => {
    Sinon.stub(uiStateService, 'setSetting');
    const chart = new FlightSynchronizedCharts({
      flightPoints,
      onPointHover: () => {}
    });
    chart.setState = updater => {
      const next = typeof updater === 'function' ? updater(chart.state) : updater;
      chart.state = { ...chart.state, ...next };
    };
    const getToolbar = () => {
      const element = chart.render();
      const children = React.Children.toArray(element.props.children);
      return children.find(child => child && child.props &&
        typeof child.props.className === 'string' &&
        child.props.className.indexOf('chart-toolbar') === 0);
    };

    let toolbar = getToolbar();
    expect(toolbar.props.className).to.contain('x-bottom');
    let content = React.Children.toArray(toolbar.props.children);
    expect(content[0].props.id).to.equal('chart-overview-slider');
    expect(content[1].props.disabled).to.equal(true);
    expect(content[1].props.title).to.equal('Reset zoom');
    expect(content[1].props.children.props.src).to.equal('/static/icons/chart-reset-zoom.svg');
    expect(content[2].props.title).to.equal('Move slider above charts');
    expect(content[2].props.children.props.src).to.equal('/static/icons/chart-row-swap.svg');

    chart.state = { ...chart.state, isZoomed: true };
    toolbar = getToolbar();
    expect(React.Children.toArray(toolbar.props.children)[1].props.disabled).to.equal(false);

    chart.toggleToolbarPosition();
    toolbar = getToolbar();
    expect(toolbar.props.className).to.contain('x-top');
    content = React.Children.toArray(toolbar.props.children);
    expect(content[2].props.title).to.equal('Move slider below charts');
    expect(content[2].props['aria-pressed']).to.equal(true);
    expect(uiStateService.setSetting.calledOnceWithExactly('flightChartsToolbarTop', true))
      .to.equal(true);
  });

  it('rescales the y axis to the zoomed time window', () => {
    Sinon.stub(Altitude, 'getUserAltitudeUnit').returns('meters');
    Sinon.stub(Altitude, 'getUserAltitudeUnitShort').returns('m');
    Sinon.stub(Altitude, 'getUserVelocityUnit').returns('m/s');
    Sinon.stub(Distance, 'getUserDistanceUnitShort').returns('km');
    Sinon.stub(Altitude, 'getAltitudeInGivenUnits').callsFake(value => value);
    Sinon.stub(Distance, 'getDistance').returns(1000);
    Sinon.stub(Distance, 'getDistanceInGivenUnits').returns(1);

    const points = [
      { airtimeInSeconds: 0, altInPilotUnit: 1000, altitude: 1000, lat: 45, lng: 10 },
      { airtimeInSeconds: 60, altInPilotUnit: 1100, altitude: 1100, lat: 45.001, lng: 10.001 },
      { airtimeInSeconds: 120, altInPilotUnit: 1200, altitude: 1200, lat: 45.002, lng: 10.002 }
    ];
    const chart = new FlightSynchronizedCharts({
      flightPoints: points,
      minAltitude: 900,
      onPointHover: () => {}
    });
    const config = chart.getChartConfigs()[0];
    const range = { startValue: 50, endValue: 130 };
    const visible = chart.getVisibleYRange(config, range);
    expect(visible.min).to.be.closeTo(1092, 0.001);
    expect(visible.max).to.be.closeTo(1208, 0.001);
    expect(chart.getVisibleYRange(config, null)).to.equal(null);

    const entry = { config };
    const zoomedAxis = chart.buildDynamicAxisOption(entry, range);
    expect(zoomedAxis.yAxis.min).to.be.closeTo(1092, 0.001);
    expect(zoomedAxis.yAxis.max).to.be.closeTo(1208, 0.001);
    expect(zoomedAxis.xAxis.interval).to.equal(chart.getZoomTickInterval(80));
    const fullAxis = chart.buildDynamicAxisOption(entry, null);
    expect(fullAxis.yAxis).to.deep.equal({ min: 900, max: null });
    expect(chart.getZoomTickInterval(10)).to.equal(2);
    expect(chart.getZoomTickInterval(60)).to.equal(10);
  });

  it('synchronizes zoom across charts and reports the point range', () => {
    const points = [
      { airtimeInSeconds: 0, altInPilotUnit: 1000, altitude: 1000, lat: 45, lng: 10 },
      { airtimeInSeconds: 60, altInPilotUnit: 1100, altitude: 1100, lat: 45.001, lng: 10.001 },
      { airtimeInSeconds: 120, altInPilotUnit: 1200, altitude: 1200, lat: 45.002, lng: 10.002 },
      { airtimeInSeconds: 180, altInPilotUnit: 1300, altitude: 1300, lat: 45.003, lng: 10.003 }
    ];
    const onZoomRangeChange = Sinon.spy();
    const chart = new FlightSynchronizedCharts({
      flightPoints: points,
      onPointHover: () => {},
      onZoomRangeChange
    });
    chart.setState = state => {
      chart.state = { ...chart.state, ...state };
    };
    const firstChart = {
      setOption: Sinon.spy()
    };
    const secondChart = {
      setOption: Sinon.spy()
    };
    const overviewChart = {
      setOption: Sinon.spy()
    };
    const config = {
      type: 'altitude',
      series: [ {
        name: 'Altitude',
        data: [
          { x: 0, y: 1000 },
          { x: 60, y: 1100 },
          { x: 120, y: 1200 },
          { x: 180, y: 1300 }
        ]
      } ],
      minYAxis: 900
    };
    chart.chartEntries = [
      { chart: firstChart, type: 'altitude', config },
      { chart: secondChart, type: 'lift', config: { ...config, type: 'lift', minYAxis: undefined } },
      { chart: overviewChart, type: 'overview', isOverview: true }
    ];

    chart.applyZoomRange({ startValue: 60, endValue: 120 });

    const zoomedAxis = firstChart.setOption.firstCall.args[0];
    expect(zoomedAxis.dataZoom).to.deep.equal([ { startValue: 60, endValue: 120 } ]);
    expect(zoomedAxis.yAxis.min).to.be.closeTo(1092, 0.001);
    expect(zoomedAxis.yAxis.max).to.be.closeTo(1208, 0.001);
    expect(secondChart.setOption.firstCall.args[0].dataZoom).to.deep.equal([
      { startValue: 60, endValue: 120 }
    ]);
    expect(overviewChart.setOption.firstCall.args[0]).to.deep.equal({
      dataZoom: [ { startValue: 60, endValue: 120 } ]
    });
    expect(chart.state.isZoomed).to.equal(true);
    expect(onZoomRangeChange.calledOnceWithExactly({
      startIndex: 1,
      endIndex: 2
    })).to.equal(true);

    chart.resetZoom();

    const resetFirst = firstChart.setOption.secondCall.args[0];
    const resetSecond = secondChart.setOption.secondCall.args[0];
    const resetOverview = overviewChart.setOption.secondCall.args[0];
    expect(resetFirst.dataZoom).to.deep.equal([ { startValue: 0, endValue: 180 } ]);
    expect(resetFirst.yAxis).to.deep.equal({ min: 900, max: null });
    expect(resetSecond.dataZoom).to.deep.equal([ { startValue: 0, endValue: 180 } ]);
    expect(resetSecond.yAxis).to.deep.equal({ min: null, max: null });
    expect(resetOverview).to.deep.equal({
      dataZoom: [ { startValue: 0, endValue: 180 } ]
    });
    expect(chart.state.isZoomed).to.equal(false);
    expect(onZoomRangeChange.secondCall.args[0]).to.equal(null);
  });

  it('reads the zoomed range from the chart axis extent', () => {
    const points = [
      { airtimeInSeconds: 0, altInPilotUnit: 1000, altitude: 1000, lat: 45, lng: 10 },
      { airtimeInSeconds: 60, altInPilotUnit: 1100, altitude: 1100, lat: 45.001, lng: 10.001 },
      { airtimeInSeconds: 180, altInPilotUnit: 1200, altitude: 1200, lat: 45.002, lng: 10.002 }
    ];
    const chart = new FlightSynchronizedCharts({
      flightPoints: points,
      onPointHover: () => {}
    });
    const fakeChart = extent => ({
      getModel: () => ({
        getComponent: () => ({
          axis: {
            scale: {
              getExtent: () => extent
            }
          }
        })
      })
    });

    expect(chart.getChartZoomRange(fakeChart([60, 120]))).to.deep.equal({
      startValue: 60,
      endValue: 120
    });
    expect(chart.getChartZoomRange(fakeChart([0, 180]))).to.equal(null);
    expect(chart.getChartZoomRange(fakeChart([-5, 500]))).to.equal(null);
    expect(chart.getChartZoomRange(null)).to.equal(null);
  });

  it('does not treat a chart pan drag as point hover or click', () => {
    const clock = Sinon.useFakeTimers();
    const points = [
      { airtimeInSeconds: 0, altInPilotUnit: 1000, altitude: 1000, lat: 45, lng: 10 },
      { airtimeInSeconds: 60, altInPilotUnit: 1100, altitude: 1100, lat: 45.001, lng: 10.001 }
    ];
    const onPointClick = Sinon.spy();
    const onPointHover = Sinon.spy();
    const chart = new FlightSynchronizedCharts({
      flightPoints: points,
      onPointClick,
      onPointHover
    });
    const entry = {};
    Sinon.stub(chart, 'getPointIndexAtEvent').returns(0);
    chart.queuePointHover = Sinon.spy();

    chart.handleZrMouseDown({ offsetX: 10, offsetY: 10 }, entry);
    chart.handleZrMouseMove({ offsetX: 20, offsetY: 10 }, entry);
    expect(entry.isDragging).to.equal(true);
    expect(chart.queuePointHover.called).to.equal(false);
    chart.handleZrMouseUp(entry);
    chart.handleZrClick({ offsetX: 20, offsetY: 10 }, entry);
    expect(onPointClick.called).to.equal(false);

    clock.tick(1);
    chart.handleZrClick({ offsetX: 20, offsetY: 10 }, entry);
    expect(onPointClick.calledOnceWithExactly(0)).to.equal(true);
  });
});
