/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import StatsGrid from '../../src/components/stats-views/stats-grid';
import {
  STATS_PANE_CATALOG,
  createDefaultStatsLayout
} from '../../src/components/stats-views/stats-pane-catalog';


describe('StatsGrid component', () => {
  const renderGrid = (props = {}) => render(
    <StatsGrid
      layout={createDefaultStatsLayout()}
      onChangeLayout={Sinon.spy()}
      renderPaneContent={pane => <div className='test-chart'>{pane.id}</div>}
      {...props}
    />
  );

  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('renders a pane for every layout item with its chart content', () => {
    const { container } = renderGrid();
    const layout = createDefaultStatsLayout();

    const panes = container.querySelectorAll('.stats-pane');
    expect(panes).to.have.lengthOf(layout.length);
    expect(container.querySelectorAll('.test-chart')).to.have.lengthOf(layout.length);
    expect(container.querySelector('.stats-pane-title').textContent)
      .to.equal('Total number of flights');
  });

  it('renders a placeholder when no pane renderer is provided', () => {
    const { container } = renderGrid({ renderPaneContent: undefined });

    expect(container.querySelectorAll('.stats-pane-placeholder')).to.have.lengthOf(8);
  });

  it('adds a missing pane from the Add pane dropdown', () => {
    const onChangeLayout = Sinon.spy();
    const { container } = renderGrid({ onChangeLayout });

    fireEvent.click(container.querySelector('.stats-add-pane-button'));
    const options = Array.from(container.querySelectorAll('.stats-add-pane-option'));
    expect(options.map(option => option.textContent.trim()))
      .to.include('Airtime by glider');

    const option = options.find(item => item.textContent.trim() === 'Airtime by glider');
    fireEvent.click(option);

    expect(onChangeLayout.calledOnce).to.equal(true);
    const nextLayout = onChangeLayout.firstCall.args[0];
    const added = nextLayout.find(item => item.i === 'airtimeByGlider');
    expect(added).to.be.ok;
    expect(added.w).to.equal(6);
    expect(added.h).to.equal(4);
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
    const { container } = renderGrid({ layout: fullLayout });

    fireEvent.click(container.querySelector('.stats-add-pane-button'));
    expect(container.querySelector('.stats-add-pane-empty').textContent)
      .to.contain('All panes added');
  });

  it('removes a pane and resets the layout', () => {
    const onChangeLayout = Sinon.spy();
    const layout = [
      { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 }
    ];
    const { container, rerender } = renderGrid({ layout, onChangeLayout });

    fireEvent.click(container.querySelector('.stats-pane-remove'));
    expect(onChangeLayout.calledOnce).to.equal(true);
    expect(onChangeLayout.firstCall.args[0]).to.deep.equal([]);

    rerender(
      <StatsGrid
        layout={layout}
        onChangeLayout={onChangeLayout}
        renderPaneContent={pane => <div>{pane.id}</div>}
      />
    );
    fireEvent.click(container.querySelector('.stats-reset-layout-button'));
    expect(onChangeLayout.secondCall.args[0]).to.deep.equal(createDefaultStatsLayout());
  });

  it('does not fire layout changes when resetting an already default layout', () => {
    const onChangeLayout = Sinon.spy();
    const { container } = renderGrid({ onChangeLayout });

    fireEvent.click(container.querySelector('.stats-reset-layout-button'));
    expect(onChangeLayout.called).to.equal(false);
  });

  it('renders an empty message for an empty layout', () => {
    const { container } = renderGrid({ layout: [] });

    expect(container.querySelector('.stats-grid-empty').textContent)
      .to.contain('No panes');
  });

  it('renders a static stacked layout on mobile viewports', () => {
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: undefined
    });
    window.innerWidth = 500;

    const { container } = renderGrid();

    expect(container.querySelector('.stats-grid-mobile')).to.be.ok;
    expect(container.querySelector('.react-grid-layout')).to.not.be.ok;
    expect(container.querySelectorAll('.stats-grid-mobile-list .stats-pane'))
      .to.have.lengthOf(createDefaultStatsLayout().length);
    expect(container.querySelector('.stats-pane-drag-handle')).to.be.ok;

    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    }
    window.innerWidth = originalInnerWidth;
  });

  it('closes the Add pane dropdown on Escape and outside clicks', () => {
    const { container } = renderGrid();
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
