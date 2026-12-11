const EARTH_CIRCUMFERENCE_METERS = 40075016.686;
const METERS_PER_DEGREE_LATITUDE = 110540;
const METERS_PER_DEGREE_LONGITUDE = 111320;
const DEFAULT_HOVER_MARGIN_PX = 10;


/**
 * Converts a position to approximate screen offsets from the cursor, using the
 * Web Mercator scale at the cursor's latitude.
 * @param {{lat: number, lng: number}} point
 * @param {number} lat
 * @param {number} lng
 * @param {number} metersPerPixel
 * @param {number} longitudeScale
 * @returns {{x: number, y: number}}
 */
function toScreenOffset(point, lat, lng, metersPerPixel, longitudeScale) {
  return {
    x: ((point.lng - lng) * longitudeScale) / metersPerPixel,
    y: ((point.lat - lat) * METERS_PER_DEGREE_LATITUDE) / metersPerPixel
  };
}


/**
 * Finds the track point closest to the cursor when it is within a small pixel
 * margin. Segments between points are considered too, so hovering the drawn
 * line works even at high zoom where points are far apart.
 * @param {Array<{lat: number, lng: number}>} trackPoints
 * @param {number} lat
 * @param {number} lng
 * @param {number} zoom
 * @param {number} [marginPx]
 * @returns {number|null} - index of the nearest point, or null when outside the margin
 */
export function findNearestTrackIndex(trackPoints, lat, lng, zoom, marginPx = DEFAULT_HOVER_MARGIN_PX) {
  if (!trackPoints || !trackPoints.length ||
    !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)
  ) {
    return null;
  }

  const latitudeRadians = lat * Math.PI / 180;
  const metersPerPixel = (EARTH_CIRCUMFERENCE_METERS * Math.cos(latitudeRadians)) /
    (256 * Math.pow(2, zoom));
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) {
    return null;
  }

  const longitudeScale = METERS_PER_DEGREE_LONGITUDE * Math.cos(latitudeRadians);
  const offsets = trackPoints.map(point => (
    toScreenOffset(point, lat, lng, metersPerPixel, longitudeScale)
  ));
  const marginSquared = marginPx * marginPx;

  let closestIndex = null;
  let closestDistanceSquared = Infinity;

  offsets.forEach((offset, index) => {
    const distanceSquared = offset.x * offset.x + offset.y * offset.y;
    if (distanceSquared < closestDistanceSquared) {
      closestDistanceSquared = distanceSquared;
      closestIndex = index;
    }

    if (index === 0) {
      return;
    }

    const previous = offsets[index - 1];
    const deltaX = offset.x - previous.x;
    const deltaY = offset.y - previous.y;
    const lengthSquared = deltaX * deltaX + deltaY * deltaY;
    if (lengthSquared <= 0) {
      return;
    }

    // Distance from the cursor (origin) to the segment between the points.
    const projection = -(previous.x * deltaX + previous.y * deltaY) / lengthSquared;
    const ratio = Math.max(0, Math.min(1, projection));
    const closestX = previous.x + ratio * deltaX;
    const closestY = previous.y + ratio * deltaY;
    const segmentDistanceSquared = closestX * closestX + closestY * closestY;

    if (segmentDistanceSquared < closestDistanceSquared) {
      closestDistanceSquared = segmentDistanceSquared;
      const previousDistanceSquared = previous.x * previous.x + previous.y * previous.y;
      closestIndex = previousDistanceSquared <= distanceSquared ? index - 1 : index;
    }
  });

  return closestDistanceSquared <= marginSquared ? closestIndex : null;
}


export default findNearestTrackIndex;
