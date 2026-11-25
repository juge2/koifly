'use strict';

const frontendAssets = {
  // Your google-maps-api key to access Google Maps JavaScript, Elevation and Geocoding APIs.
  // Required to see maps in the UI.
  googleMapsApiKey: 'key',

  // Optional Cesium ion access token (https://ion.cesium.com/tokens).
  // When set, the 3D map uses Cesium World Terrain and high-resolution ion imagery.
  // Without a token, the 3D map falls back to OpenStreetMap imagery and a flat globe.
  cesiumIonToken: null,

  // Replace with your home site coordinates,
  // they will be used as a fallback if a map doesn't have any site or flight track to display.
  mapCenters: {
    world: { lat: 48.693829, lng: -98.893716 }, // USA
    region: { lat: 49.2827291, lng: -123.1207375 } // Vancouver
  }
};

module.exports = frontendAssets;
