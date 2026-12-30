import * as echarts from 'echarts/core';
import {
  BarChart,
  LineChart,
  PieChart,
  ScatterChart
} from 'echarts/charts';
import {
  AxisPointerComponent,
  DataZoomComponent,
  GridComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent
} from 'echarts/components';
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers';


if (process.env.NODE_ENV === 'testing') {
  // jsdom has no canvas 2d context; use zrender's text measurement fallback.
  echarts.setPlatformAPI({ createCanvas: () => null });
}

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  AxisPointerComponent,
  DataZoomComponent,
  GridComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer,
  SVGRenderer
]);


export function getChartRenderer() {
  // jsdom has no canvas 2d context; use SVG there and canvas in browsers.
  return process.env.NODE_ENV === 'testing' ? 'svg' : 'canvas';
}

export default echarts;
