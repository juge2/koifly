import { expect } from 'chai';
import Sinon from 'sinon';
import BubbleChart from '../../src/components/common/charts/buble-chart';
import FlightSynchronizedCharts from '../../src/components/flight-views/flight-synchronized-charts';
import HistogramChart from '../../src/components/common/charts/histogram-chart';
import PieChart from '../../src/components/common/charts/pie-chart';
import Altitude from '../../src/utils/altitude';
import Distance from '../../src/utils/distance';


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

    expect(configs.map(config => config.type)).to.deep.equal([
      'altitude', 'lift', 'distance', 'glide'
    ]);
    expect(altitudeOption.series[0].type).to.equal('line');
    expect(altitudeOption.series[0].markArea.data).to.have.length(2);
    expect(altitudeOption.series[0].markLine.data.length).to.be.at.least(3);
  });
});
