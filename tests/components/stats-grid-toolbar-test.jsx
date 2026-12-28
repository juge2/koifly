/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import StatsGridToolbar from '../../src/components/stats-views/stats-grid-toolbar';
import {
  STATS_PANE_CATALOG,
  createDefaultStatsLayout
} from '../../src/components/stats-views/stats-pane-catalog';


describe('StatsGridToolbar component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  const renderToolbar = (props = {}) => render(
    <StatsGridToolbar
      layout={createDefaultStatsLayout()}
      onAddPane={Sinon.spy()}
      onResetLayout={Sinon.spy()}
      {...props}
    />
  );

  it('adds a missing pane from the Add pane dropdown', () => {
    const onAddPane = Sinon.spy();
    const { container } = renderToolbar({ onAddPane });

    fireEvent.click(container.querySelector('.stats-add-pane-button'));
    const options = Array.from(container.querySelectorAll('.stats-add-pane-option'));
    expect(options.map(option => option.textContent.trim()))
      .to.include('Airtime by glider');

    const option = options.find(item => item.textContent.trim() === 'Airtime by glider');
    fireEvent.click(option);

    expect(onAddPane.calledOnceWithExactly('airtimeByGlider')).to.equal(true);
    expect(container.querySelector('.stats-add-pane-dropdown')).to.not.be.ok;
  });

  it('shows an empty state when all panes are added', () => {
    const fullLayout = STATS_PANE_CATALOG.map((pane, index) => ({
      i: pane.id,
      x: 0,
      y: index * 4,
      w: 6,
      h: 4
    }));
    const { container } = renderToolbar({ layout: fullLayout });

    fireEvent.click(container.querySelector('.stats-add-pane-button'));
    expect(container.querySelector('.stats-add-pane-empty').textContent)
      .to.contain('All panes added');
  });

  it('resets the layout', () => {
    const onResetLayout = Sinon.spy();
    const { container } = renderToolbar({ onResetLayout });

    fireEvent.click(container.querySelector('.stats-reset-layout-button'));
    expect(onResetLayout.calledOnce).to.equal(true);
  });

  it('closes the Add pane dropdown on Escape and outside clicks', () => {
    const { container } = renderToolbar();
    const button = container.querySelector('.stats-add-pane-button');

    fireEvent.click(button);
    expect(container.querySelector('.stats-add-pane-dropdown')).to.be.ok;
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.stats-add-pane-dropdown')).to.not.be.ok;

    fireEvent.click(button);
    fireEvent.mouseDown(document.body);
    expect(container.querySelector('.stats-add-pane-dropdown')).to.not.be.ok;
  });
});
