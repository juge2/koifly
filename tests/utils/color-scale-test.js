import { expect } from 'chai';
import ColorScale from '../../src/utils/color-scale';


describe('ColorScale', () => {
  const stops = [
    { value: -10, color: '#0000ff' },
    { value: 0, color: '#ffffff' },
    { value: 10, color: '#ff0000' }
  ];

  describe('getColor', () => {
    it('returns the first color for values below the scale', () => {
      expect(ColorScale.getColor(stops, -20)).to.equal('#0000ff');
    });

    it('returns the last color for values above the scale', () => {
      expect(ColorScale.getColor(stops, 20)).to.equal('#ff0000');
    });

    it('returns exact stop colors', () => {
      expect(ColorScale.getColor(stops, 0)).to.equal('#ffffff');
    });

    it('interpolates between stops', () => {
      expect(ColorScale.getColor(stops, 5)).to.equal('#ff8080');
      expect(ColorScale.getColor(stops, -5)).to.equal('#8080ff');
    });

    it('returns a fallback color for an empty scale', () => {
      expect(ColorScale.getColor([], 1)).to.equal('#999999');
    });
  });

  describe('mix', () => {
    it('returns the start color at ratio 0', () => {
      expect(ColorScale.mix('#123456', '#abcdef', 0)).to.equal('#123456');
    });

    it('returns the end color at ratio 1', () => {
      expect(ColorScale.mix('#123456', '#abcdef', 1)).to.equal('#abcdef');
    });

    it('clamps the ratio', () => {
      expect(ColorScale.mix('#000000', '#ffffff', 2)).to.equal('#ffffff');
      expect(ColorScale.mix('#000000', '#ffffff', -1)).to.equal('#000000');
    });
  });

  describe('getGradientCss', () => {
    it('builds positions from the stop values', () => {
      const gradient = ColorScale.getGradientCss(stops);

      expect(gradient).to.contain('#0000ff 0%');
      expect(gradient).to.contain('#ffffff 50%');
      expect(gradient).to.contain('#ff0000 100%');
    });

    it('returns transparent for an empty scale', () => {
      expect(ColorScale.getGradientCss([])).to.equal('transparent');
    });
  });
});
