import fs from 'fs';
import path from 'path';
import React from 'react';
import { expect } from 'chai';
import CesiumFlightMap from '../../src/components/common/maps/cesium-flight-map';
import FlightMapAndCharts from '../../src/components/flight-views/flight-map-and-charts';


const ICON_DIR = path.join(__dirname, '../../public/static/icons');
const ACTIVE_COLOR = '#1F95C7';
const INACTIVE_COLOR = '#767F83';
const INACTIVE_SLASH = 'M3 3l18 18';

function readIcon(name) {
  return fs.readFileSync(path.join(ICON_DIR, name), 'utf8');
}

function findButton(children, titlePart) {
  return React.Children.toArray(children)
    .flatMap(child => child && child.props && child.props.children
      ? [ child ].concat(React.Children.toArray(child.props.children)
        .filter(grandChild => grandChild && grandChild.props))
      : [ child ])
    .find(child => child && child.props && typeof child.props.title === 'string' &&
      child.props.title.includes(titlePart));
}


describe('map control icons', () => {
  it('uses blue normal icons when active and gray slashed icons when inactive', () => {
    const iconPairs = [
      ['flight-notes-visible.svg', 'flight-notes-hidden.svg'],
      ['flight-media-visible.svg', 'flight-media-hidden.svg'],
      ['flight-xc-visible.svg', 'flight-xc-hidden.svg'],
      ['flight-map-stats.svg', 'flight-map-stats-hidden.svg']
    ];

    iconPairs.forEach(([activeName, inactiveName]) => {
      const active = readIcon(activeName);
      const inactive = readIcon(inactiveName);

      expect(active).to.contain(`stroke="${ACTIVE_COLOR}"`);
      expect(active).to.not.contain(INACTIVE_SLASH);
      expect(inactive).to.contain(`stroke="${INACTIVE_COLOR}"`);
      expect(inactive).to.contain(INACTIVE_SLASH);
    });
  });

  it('switches the 2D point stats icon with its visibility', () => {
    const view = new FlightMapAndCharts();
    view.props = {};
    view.state = Object.assign({}, view.state, {
      mapProvider: 'google',
      isStatsVisible: false
    });

    let statsButton = findButton(view.renderMapOverlayControls().props.children, 'point stats');
    expect(statsButton.props.icon).to.equal('/static/icons/flight-map-stats-hidden.svg');

    view.state.isStatsVisible = true;
    statsButton = findButton(view.renderMapOverlayControls().props.children, 'point stats');
    expect(statsButton.props.icon).to.equal('/static/icons/flight-map-stats.svg');
  });

  it('switches the 3D point stats icon with its visibility', () => {
    const view = new CesiumFlightMap();
    view.props = {};
    view.state = Object.assign({}, view.state, { showStats: false });

    let statsButton = findButton(view.renderTopLeftControls().props.children, 'point stats');
    expect(statsButton.props.icon).to.equal('/static/icons/flight-map-stats-hidden.svg');

    view.state.showStats = true;
    statsButton = findButton(view.renderTopLeftControls().props.children, 'point stats');
    expect(statsButton.props.icon).to.equal('/static/icons/flight-map-stats.svg');
  });
});
