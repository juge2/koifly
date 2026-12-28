/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import StatsPane from '../../src/components/stats-views/stats-pane';


describe('StatsPane component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('shows the title and children, and removes by pane id', () => {
    const onRemove = Sinon.spy();
    const { container } = render(
      <StatsPane paneId='flightsBySite' title='Total number of flights' onRemove={onRemove}>
        <div className='pane-content'>chart</div>
      </StatsPane>
    );

    expect(container.querySelector('.stats-pane-title').textContent)
      .to.equal('Total number of flights');
    expect(container.querySelector('.stats-pane-body .pane-content').textContent)
      .to.equal('chart');

    fireEvent.click(container.querySelector('.stats-pane-remove'));
    expect(onRemove.calledOnceWithExactly('flightsBySite')).to.equal(true);
  });

  it('omits the remove button when no remove handler is given', () => {
    const { container } = render(
      <StatsPane paneId='flightsBySite' title='Flights'>content</StatsPane>
    );

    expect(container.querySelector('.stats-pane-remove')).to.not.be.ok;
  });

  it('renders an aggregation selector and summary stats when provided', () => {
    const onAggregationChange = Sinon.spy();
    const { container } = render(
      <StatsPane
        paneId='airtimeBySite'
        title='Total airtime'
        aggregation='avg'
        aggregationOptions={[
          { value: 'sum', label: 'Total' },
          { value: 'avg', label: 'Average' },
          { value: 'max', label: 'Max' },
          { value: 'min', label: 'Min' }
        ]}
        onAggregationChange={onAggregationChange}
        summary={(
          <span className='stats-pane-summary-item'>
            <span className='stats-pane-summary-label'>Total</span>
            <span className='stats-pane-summary-value'>3 h</span>
          </span>
        )}
      >
        <div>chart</div>
      </StatsPane>
    );

    const select = container.querySelector('.stats-pane-aggregation');
    expect(select.value).to.equal('avg');
    fireEvent.change(select, { target: { value: 'max' } });
    expect(onAggregationChange.calledOnceWithExactly('airtimeBySite', 'max')).to.equal(true);
    expect(container.querySelector('.stats-pane-summary').textContent).to.contain('Total');
    expect(container.querySelector('.stats-pane-summary').textContent).to.contain('3 h');
  });

  it('hides the aggregation selector when there is only one option', () => {
    const { container } = render(
      <StatsPane
        paneId='flightsBySite'
        title='Total number of flights'
        aggregation='sum'
        aggregationOptions={[ { value: 'sum', label: 'Total' } ]}
      >
        <div>chart</div>
      </StatsPane>
    );

    expect(container.querySelector('.stats-pane-aggregation')).to.not.be.ok;
  });

  it('notifies when its body is resized', () => {
    const originalResizeObserver = global.ResizeObserver;
    const observers = [];
    class FakeResizeObserver {
      constructor(callback) {
        this.callback = callback;
        this.observed = [];
        observers.push(this);
      }
      observe(element) {
        this.observed.push(element);
      }
      disconnect() {
        this.disconnected = true;
      }
    }
    global.ResizeObserver = FakeResizeObserver;

    const onResize = Sinon.spy();
    const { container } = render(
      <StatsPane paneId='flightsBySite' title='Flights' onResize={onResize}>
        <div>chart</div>
      </StatsPane>
    );

    expect(observers).to.have.lengthOf(1);
    expect(observers[0].observed[0]).to.equal(container.querySelector('.stats-pane-body'));

    observers[0].callback([]);
    expect(onResize.calledOnce).to.equal(true);

    cleanup();
    expect(observers[0].disconnected).to.equal(true);
    global.ResizeObserver = originalResizeObserver;
  });
});
