const DEFAULT_TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const TILE_SIZE = 256;
const DEFAULT_MAX_LEVEL = 15;
const TERRARIUM_OFFSET = 32768;


function getTileUrl(template, x, y, level) {
  return template
    .replace(/\{z\}/g, level)
    .replace(/\{x\}/g, x)
    .replace(/\{y\}/g, y);
}


/**
 * Converts a Terrarium-encoded terrain tile into Cesium heightmap data.
 * Terrarium stores elevation as (R * 256 + G + B / 256) - 32768 meters.
 * @param {object} Cesium - Cesium namespace.
 * @param {ImageBitmap|HTMLImageElement} image
 * @returns {object} - Cesium.HeightmapTerrainData
 */
function decodeTerrariumTile(Cesium, image) {
  const width = image.width || TILE_SIZE;
  const height = image.height || TILE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('Unable to decode terrain tiles: canvas is unavailable.');
  }

  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const buffer = new Float32Array(width * height);

  for (let index = 0, pixel = 0; index < buffer.length; index++, pixel += 4) {
    buffer[index] = (
      pixels[pixel] * 256 +
      pixels[pixel + 1] +
      pixels[pixel + 2] / 256
    ) - TERRARIUM_OFFSET;
  }

  if (image.close) {
    image.close();
  }

  return new Cesium.HeightmapTerrainData({
    buffer,
    width,
    height,
    childTileMask: 15
  });
}


/**
 * Creates a Cesium terrain provider backed by Terrarium encoded tiles.
 * Terrarium tiles need no token, so 3D terrain works without a Cesium ion key.
 * @param {object} Cesium - Cesium namespace.
 * @param {object} [options]
 * @param {string} [options.url] - Tile URL template with {z}, {x} and {y}.
 * @param {number} [options.maxLevel] - Highest tile level available.
 * @returns {object} - Cesium.TerrainProvider instance
 */
export function createTerrariumTerrainProvider(Cesium, options = {}) {
  const url = options.url || DEFAULT_TERRARIUM_URL;
  const maximumLevel = options.maxLevel === undefined ? DEFAULT_MAX_LEVEL : options.maxLevel;

  // Cesium's TerrainProvider constructor throws when called directly, so this
  // class implements the interface and is linked to its prototype instead.
  class TerrariumTerrainProvider {
    constructor() {
      this._tilingScheme = new Cesium.WebMercatorTilingScheme();
      this._errorEvent = new Cesium.Event();
      this._maximumLevel = maximumLevel;
      this._levelZeroMaximumGeometricError =
        Cesium.TerrainProvider.getEstimatedLevelZeroGeometricErrorForAHeightmap(
          this._tilingScheme.ellipsoid,
          TILE_SIZE,
          this._tilingScheme.getNumberOfXTilesAtLevel(0)
        );
    }

    get tilingScheme() {
      return this._tilingScheme;
    }

    get errorEvent() {
      return this._errorEvent;
    }

    get credit() {
      return undefined;
    }

    get hasWaterMask() {
      return false;
    }

    get hasVertexNormals() {
      return false;
    }

    get availability() {
      return undefined;
    }

    getLevelMaximumGeometricError(level) {
      return this._levelZeroMaximumGeometricError / (1 << level);
    }

    getTileDataAvailable(x, y, level) {
      return level <= this._maximumLevel;
    }

    loadTileDataAvailability() {
      return undefined;
    }

    requestTileGeometry(x, y, level, request) {
      const promise = Cesium.Resource.fetchImage({
        url: getTileUrl(url, x, y, level),
        request,
        preferImageBitmap: true,
        // Terrarium stores elevation in the raw RGB channels, so color
        // management must not alter the pixel values.
        skipColorSpaceConversion: true
      });

      if (!promise) {
        return undefined;
      }

      return promise.then(image => decodeTerrariumTile(Cesium, image));
    }
  }

  Object.setPrototypeOf(TerrariumTerrainProvider.prototype, Cesium.TerrainProvider.prototype);

  return new TerrariumTerrainProvider();
}


export { DEFAULT_TERRARIUM_URL };
