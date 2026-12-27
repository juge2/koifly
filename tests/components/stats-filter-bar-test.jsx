/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import StatsFilterBar from '../../src/components/stats-views/stats-filter-bar';
import uiStateService from '../../src/services/ui-state-service';


describe('StatsFilterBar component', () => {
  const rows = [
    {
      dateNum: 20260110,
      siteName: 'Alpha',
      pilotName: 'Pilot One',
      gliderName: 'Wing'
    },
    {
      dateNum: 20260420,
      siteName: 'Beta',
      pilotName: 'Buddy',
      gliderName: 'Discus'
    }
  ];

  const renderBar = (props = {}) => render(
    <StatsFilterBar
      filters={{}}
      rows={rows}
      currentPilotName='Pilot One'
      onChange={Sinon.spy()}
      {...props}
    />
  );

  beforeEach(() => {
    uiStateService.reset();
  });

  afterEach(() => {
    cleanup();
    uiStateService.reset();
    Sinon.restore();
  });

  it('shows all filter chips with All when no filters are active', () => {
    const { container } = renderBar();

    const chips = Array.from(container.querySelectorAll('.stats-filter-chip'));
    expect(chips).to.have.lengthOf(4);
    expect(chips.map(chip => chip.querySelector('.filter-chip-label').textContent))
      .to.deep.equal(['Site', 'Pilot', 'Glider', 'Time range']);
    chips.forEach(chip => {
      expect(chip.classList.contains('x-inactive')).to.equal(true);
      expect(chip.querySelector('.filter-chip-value').textContent.trim()).to.equal('All');
      expect(chip.querySelector('.filter-chip-remove')).to.not.be.ok;
    });
    expect(container.querySelector('.filter-summary-count')).to.not.be.ok;
    expect(container.querySelector('.filter-summary-clear')).to.not.be.ok;
  });

  it('shows active chips, formats values and clears all active filters', () => {
    const onChange = Sinon.spy();
    const { container } = renderBar({
      filters: {
        siteName: ['Alpha', 'Beta'],
        formattedDate: { shortcut: 'lastYear' }
      },
      onChange
    });

    const chips = Array.from(container.querySelectorAll('.stats-filter-chip'));
    expect(chips[0].classList.contains('x-inactive')).to.equal(false);
    expect(chips[0].querySelector('.filter-chip-value').textContent).to.equal('Alpha, Beta');
    expect(chips[3].querySelector('.filter-chip-value').textContent).to.equal('Last year');
    expect(chips[1].classList.contains('x-inactive')).to.equal(true);
    expect(container.querySelector('.filter-summary-count').textContent).to.contain('2 active');

    fireEvent.click(container.querySelector('.filter-summary-clear'));
    expect(onChange.calledWithExactly('siteName', 'All')).to.equal(true);
    expect(onChange.calledWithExactly('formattedDate', 'All')).to.equal(true);
    expect(onChange.callCount).to.equal(2);
  });

  it('opens a searchable select editor and emits selected site values', () => {
    const onChange = Sinon.spy();
    const { container } = renderBar({ onChange });

    fireEvent.click(container.querySelectorAll('.stats-filter-chip .filter-chip-main')[0]);
    expect(container.querySelector('.filter-editor-title').textContent).to.contain('Site');

    const search = container.querySelector('.filter-search-input');
    fireEvent.change(search, { target: { value: 'alp' } });
    const options = Array.from(container.querySelectorAll('.filter-option'))
      .map(option => option.textContent.trim());
    expect(options).to.include('Alpha');
    expect(options).to.not.include('Beta');

    fireEvent.click(container.querySelector('.filter-option:not(.active)'));
    expect(onChange.calledWithExactly('siteName', [ 'Alpha' ])).to.equal(true);

    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(container.querySelector('.filter-select-all'));
    expect(onChange.calledWithExactly('siteName', ['Alpha', 'Beta'])).to.equal(true);
  });

  it('provides a Me shortcut in the pilot editor', () => {
    const onChange = Sinon.spy();
    const { container } = renderBar({ onChange });

    fireEvent.click(container.querySelectorAll('.stats-filter-chip .filter-chip-main')[1]);
    const options = Array.from(container.querySelectorAll('.filter-option'));
    const labels = options.map(option => option.textContent.trim());
    expect(labels).to.include('Me');
    expect(labels).to.include('Buddy');
    expect(labels).to.not.include('Pilot One');

    const me = options.find(option => option.textContent.trim() === 'Me');
    fireEvent.click(me);
    expect(onChange.calledWithExactly('pilotName', [ 'Pilot One' ])).to.equal(true);
  });

  it('offers date shortcuts and custom range inputs in the time range editor', () => {
    const onChange = Sinon.spy();
    const { container } = renderBar({ onChange });

    fireEvent.click(container.querySelectorAll('.stats-filter-chip .filter-chip-main')[3]);
    expect(container.querySelector('.filter-editor-title').textContent).to.contain('Time range');

    const shortcuts = Array.from(container.querySelectorAll('.filter-date-shortcut'));
    expect(shortcuts.map(button => button.textContent.trim())).to.deep.equal([
      'This year so far',
      'One year',
      '6 months',
      'Last year'
    ]);
    fireEvent.click(shortcuts[3]);
    expect(onChange.calledWithExactly('formattedDate', { shortcut: 'lastYear' })).to.equal(true);

    const dateInputs = container.querySelectorAll('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: '2026-01-01' } });
    expect(onChange.calledWithExactly('formattedDate', {
      from: '20260101',
      to: ''
    })).to.equal(true);
  });

  it('removes a filter from its chip and closes the editor', () => {
    const onChange = Sinon.spy();
    const { container } = renderBar({
      filters: { siteName: [ 'Alpha' ] },
      onChange
    });

    fireEvent.click(container.querySelector('.stats-filter-chip .filter-chip-main'));
    expect(container.querySelector('.filter-editor')).to.be.ok;

    fireEvent.click(container.querySelector('.stats-filter-chip .filter-chip-remove'));
    expect(onChange.calledOnceWithExactly('siteName', 'All')).to.equal(true);
    expect(container.querySelector('.filter-editor')).to.not.be.ok;
  });

  it('closes the editor after clearing the edited filter', () => {
    const onChange = Sinon.spy();
    const { container } = renderBar({
      filters: { siteName: [ 'Alpha' ] },
      onChange
    });

    fireEvent.click(container.querySelector('.stats-filter-chip .filter-chip-main'));
    const allOption = Array.from(container.querySelectorAll('.filter-option'))
      .find(option => option.textContent.trim() === 'All');
    fireEvent.click(allOption);

    expect(onChange.calledWithExactly('siteName', 'All')).to.equal(true);
    expect(container.querySelector('.filter-editor')).to.not.be.ok;
  });

  it('collapses and persists its state', () => {
    const first = renderBar();
    expect(first.container.querySelectorAll('.stats-filter-chip')).to.have.lengthOf(4);

    fireEvent.click(first.container.querySelector('.filter-summary-toggle'));
    expect(first.container.querySelector('.stats-filter-bar').classList.contains('x-collapsed'))
      .to.equal(true);
    expect(first.container.querySelectorAll('.stats-filter-chip')).to.have.lengthOf(0);
    expect(uiStateService.getSetting('statsFilterCollapsed')).to.equal(true);
    first.unmount();

    const second = renderBar();
    expect(second.container.querySelector('.stats-filter-bar').classList.contains('x-collapsed'))
      .to.equal(true);
  });
});
