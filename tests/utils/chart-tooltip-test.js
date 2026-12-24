import { expect } from 'chai';
import {
  CHART_TOOLTIP_CSS,
  centerTooltipHighlight,
  getStatsTooltipOptions,
  getVisibleTooltipPosition
} from '../../src/utils/chart-tooltip';


describe('chart tooltip placement', () => {
  const chartEl = {
    getBoundingClientRect: () => ({
      left: 100,
      top: 200,
      right: 700,
      bottom: 400,
      width: 600,
      height: 200
    })
  };

  it('keeps a long tooltip inside the viewport and returns chart-local coordinates', () => {
    const position = getVisibleTooltipPosition(chartEl, [100, 30], [220, 700]);

    // Pointer is at viewport (200, 230); a 700px tooltip must be clamped to
    // the top viewport margin while still converted back to chart space.
    expect(position[0]).to.equal(112);
    expect(position[1]).to.equal(-192);
  });

  it('moves the tooltip to the left when there is not enough room on the right', () => {
    const rightEdgeChart = {
      getBoundingClientRect: () => ({
        left: 900,
        top: 100,
        right: 1020,
        bottom: 300,
        width: 120,
        height: 200
      })
    };
    const position = getVisibleTooltipPosition(rightEdgeChart, [40, 30], [220, 100]);
    expect(position[0]).to.be.below(0);
  });

  it('provides body-attached viewport-positioned tooltip options', () => {
    const options = getStatsTooltipOptions({ chartEl, props: { id: 'flightNumberHistogram' } });
    expect(options.appendTo).to.equal('body');
    expect(options.enterable).to.equal(true);
    expect(options.extraCssText).to.equal(CHART_TOOLTIP_CSS);
    expect(options.className).to.contain('stats-chart-tooltip-flightNumberHistogram');
    expect(options.position).to.be.a('function');
  });

  it('centers the highlighted row inside a scrollable tooltip', () => {
    const tooltipEl = {
      clientHeight: 100,
      scrollHeight: 500,
      scrollTop: 0,
      querySelector: selector => (
        selector === 'strong'
          ? { getBoundingClientRect: () => ({ top: 420, height: 20 }) }
          : null
      ),
      getBoundingClientRect: () => ({ top: 0, height: 100 })
    };

    expect(centerTooltipHighlight(tooltipEl)).to.equal(true);
    expect(tooltipEl.scrollTop).to.equal(380);
  });

  it('does nothing when there is no highlighted row or no overflow', () => {
    const tooltipEl = {
      clientHeight: 100,
      scrollHeight: 100,
      scrollTop: 12,
      querySelector: () => null
    };
    expect(centerTooltipHighlight(tooltipEl)).to.equal(false);
    expect(tooltipEl.scrollTop).to.equal(12);
  });
});
