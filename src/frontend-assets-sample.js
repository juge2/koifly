'use strict';

const frontendAssets = {
  // Your google-maps-api key to access Google Maps JavaScript, Elevation and Geocoding APIs.
  // Required to see maps in the UI.
  googleMapsApiKey: 'key',

  // Optional Cesium ion access token (https://ion.cesium.com/tokens).
  // When set, the 3D map uses Cesium World Terrain and ion satellite imagery.
  // Without a token, the 3D map uses free Esri topo/satellite imagery and
  // token-free Terrarium terrain tiles.
  cesiumIonToken: null,

  // OpenStreetMap 2D map. Works without an API key and is always available.
  // Override the tile server (e.g. a self-hosted or commercial OSM provider):
  // osmTileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  // Attribution shown on the map. Update it when using another tile server:
  // osmAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  // Additional map styles selectable in the OSM map controls. Defaults use
  // OpenTopoMap and Esri; override or self-host these tiles as needed:
  // osmTopoTileUrl: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
  // osmTopoAttribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap (CC-BY-SA)',
  // osmTerrainTileUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
  // osmTerrainAttribution: 'Tiles &copy; Esri',
  // osmSatelliteTileUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  // osmSatelliteAttribution: 'Tiles &copy; Esri',
  // Geocoding service used for the OSM map search and address lookup:
  // nominatimUrl: 'https://nominatim.openstreetmap.org',
  // Elevation service used by the OSM map (must allow cross-origin requests):
  // osmElevationUrl: 'https://api.open-meteo.com/v1/elevation',

  // Terrain tile template used without an ion token. Supports {z}, {x} and {y}.
  // Set to null to disable 3D terrain and keep a flat globe.
  // Default: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
  // cesiumTerrainUrl: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',

  // Terrain profile refinement. After the first coarse profile is shown, the
  // server keeps loading elevation samples in the background up to this ground
  // distance between samples (smaller = more accurate and more requests).
  // terrainSampleSpacingMeters: 50,
  // Safety cap for stored samples per flight (guards against broken tracks).
  // terrainMaxSamples: 20000,

  // Terrain elevation lookup used for above-ground height and terrain profiles.
  // 'opentopodata' works without a key (public API, rate limited).
  // 'google' uses the Elevation API and the googleMapsApiKey above (billed by Google).
  // elevationProvider: 'opentopodata',

  // Point this at a self-hosted OpenTopoData instance to avoid public rate limits.
  // openTopoDataUrl: 'https://api.opentopodata.org',
  // Force a single dataset instead of choosing EU-DEM in Europe and SRTM elsewhere.
  // openTopoDataDataset: 'eudem25m',
  // Dataset used for locations outside the primary dataset coverage.
  // openTopoDataFallbackDataset: 'srtm30m',

  // Replace with your home site coordinates,
  // they will be used as a fallback if a map doesn't have any site or flight track to display.
  mapCenters: {
    world: { lat: 48.693829, lng: -98.893716 }, // USA
    region: { lat: 49.2827291, lng: -123.1207375 } // Vancouver
  }
};

module.exports = frontendAssets;
