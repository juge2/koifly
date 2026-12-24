const VIEWPORT_MARGIN = 8;
const POINTER_GAP = 12;

export const CHART_TOOLTIP_CSS = 'max-height: 80vh; overflow-y: auto;';


/**
 * Keeps a chart tooltip inside the viewport, preferring the pointer position
 * but moving it above/clamped when a long site list would overflow below.
 * Returns coordinates in the chart's local coordinate space, matching
 * ECharts' tooltip position callback contract.
 * @param {HTMLElement} chartEl
 * @param {Array<number>} point - pointer coordinates relative to the chart
 * @param {Array<number>} contentSize - [width, height] of tooltip content
 * @returns {Array<number>}
 */
export function getVisibleTooltipPosition(chartEl, point, contentSize) {
  if (!chartEl || typeof window === 'undefined' ||
    !window.innerWidth || !window.innerHeight
  ) {
    return point;
  }

  const chartRect = chartEl.getBoundingClientRect
    ? chartEl.getBoundingClientRect()
    : { left: 0, top: 0 };
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(
    Number(contentSize && contentSize[0]) || 0,
    viewportWidth - VIEWPORT_MARGIN * 2
  );
  const height = Math.min(
    Number(contentSize && contentSize[1]) || 0,
    viewportHeight - VIEWPORT_MARGIN * 2
  );
  const pointerX = chartRect.left + point[0];
  const pointerY = chartRect.top + point[1];

  let clientX = pointerX + POINTER_GAP;
  if (clientX + width > viewportWidth - VIEWPORT_MARGIN) {
    clientX = pointerX - width - POINTER_GAP;
  }
  clientX = Math.max(
    VIEWPORT_MARGIN,
    Math.min(clientX, viewportWidth - width - VIEWPORT_MARGIN)
  );

  let clientY = pointerY - height / 2;
  clientY = Math.max(
    VIEWPORT_MARGIN,
    Math.min(clientY, viewportHeight - height - VIEWPORT_MARGIN)
  );

  return [clientX - chartRect.left, clientY - chartRect.top];
}


/**
 * Shared ECharts tooltip positioning options for the stats charts.
 * @param {object} component - chart component instance with chartEl
 * @returns {object}
 */
export function getStatsTooltipOptions(component) {
  const chartId = component && component.props && component.props.id
    ? String(component.props.id)
    : 'default';
  return {
    appendTo: 'body',
    confine: false,
    enterable: true,
    className: `stats-chart-tooltip stats-chart-tooltip-${chartId}`,
    extraCssText: CHART_TOOLTIP_CSS,
    position: (point, params, dom, rect, size) => getVisibleTooltipPosition(
      component.chartEl,
      point,
      size && size.contentSize
    )
  };
}


/**
 * Centers the highlighted/selected tooltip row inside a scrollable tooltip.
 * @param {HTMLElement} tooltipEl
 * @returns {boolean} - whether a highlighted row was scrolled to
 */
export function centerTooltipHighlight(tooltipEl) {
  if (!tooltipEl || typeof tooltipEl.querySelector !== 'function') {
    return false;
  }
  const highlighted = tooltipEl.querySelector('strong');
  if (!highlighted) {
    return false;
  }

  const clientHeight = Number(tooltipEl.clientHeight) || 0;
  const maxScroll = Math.max(0, (Number(tooltipEl.scrollHeight) || 0) - clientHeight);
  if (!maxScroll || !clientHeight) {
    tooltipEl.scrollTop = 0;
    return false;
  }

  const tooltipRect = tooltipEl.getBoundingClientRect();
  const rowRect = highlighted.getBoundingClientRect();
  const rowCenter = (rowRect.top - tooltipRect.top) + (rowRect.height / 2) +
    (Number(tooltipEl.scrollTop) || 0);
  const targetScroll = Math.max(0, Math.min(rowCenter - clientHeight / 2, maxScroll));
  tooltipEl.scrollTop = targetScroll;
  return true;
}
