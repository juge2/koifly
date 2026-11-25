const HEX_PATTERN = /^#?([0-9a-f]{6})$/i;


const ColorScale = {
  /**
   * Converts a hex color to an [r, g, b] array.
   * @param {string} hex
   * @returns {number[]|null}
   */
  hexToRgb(hex) {
    const match = HEX_PATTERN.exec(hex);
    if (!match) {
      return null;
    }
    const value = parseInt(match[1], 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  },

  /**
   * Rgb components to a hex color string.
   * @param {number[]} rgb
   * @returns {string}
   */
  rgbToHex(rgb) {
    return '#' + rgb
      .map(component => Math.max(0, Math.min(255, Math.round(component))))
      .map(component => component.toString(16).padStart(2, '0'))
      .join('');
  },

  /**
   * Linearly interpolates between two hex colors.
   * @param {string} fromColor
   * @param {string} toColor
   * @param {number} ratio - 0 gives fromColor, 1 gives toColor
   * @returns {string}
   */
  mix(fromColor, toColor, ratio) {
    const from = this.hexToRgb(fromColor);
    const to = this.hexToRgb(toColor);
    if (!from || !to) {
      return fromColor;
    }
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    return this.rgbToHex([
      from[0] + (to[0] - from[0]) * clampedRatio,
      from[1] + (to[1] - from[1]) * clampedRatio,
      from[2] + (to[2] - from[2]) * clampedRatio
    ]);
  },

  /**
   * Returns a color for a value given a sorted list of color stops.
   * Values below the first stop get the first color, values above the last stop get the last one.
   * @param {Array<{value: number, color: string}>} stops - sorted by value ascending
   * @param {number} value
   * @returns {string} - hex color
   */
  getColor(stops, value) {
    if (!stops || !stops.length) {
      return '#999999';
    }
    if (value <= stops[0].value) {
      return stops[0].color;
    }
    const lastStop = stops[stops.length - 1];
    if (value >= lastStop.value) {
      return lastStop.color;
    }
    for (let index = 1; index < stops.length; index++) {
      const right = stops[index];
      if (value <= right.value) {
        const left = stops[index - 1];
        const ratio = (value - left.value) / (right.value - left.value);
        return this.mix(left.color, right.color, ratio);
      }
    }
    return lastStop.color;
  },

  /**
   * Builds a CSS linear-gradient from color stops.
   * @param {Array<{value: number, color: string}>} stops - sorted by value ascending
   * @returns {string}
   */
  getGradientCss(stops) {
    if (!stops || !stops.length) {
      return 'transparent';
    }
    const min = stops[0].value;
    const max = stops[stops.length - 1].value;
    const range = max - min || 1;
    const parts = stops.map(stop => {
      const position = ((stop.value - min) / range) * 100;
      return `${stop.color} ${Math.round(position)}%`;
    });
    return `linear-gradient(to right, ${parts.join(', ')})`;
  }
};


export default ColorScale;
