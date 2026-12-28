/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import ViewPresetsMenu from '../../src/components/common/view-presets-menu';


describe('ViewPresetsMenu component', () => {
  const presets = [
    { id: 'default', name: 'Me / This year' },
    { id: 'view-2', name: 'XC season' }
  ];

  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  function renderMenu(props = {}) {
    return render(
      <ViewPresetsMenu
        presets={presets}
        activePresetId='view-2'
        onApply={Sinon.spy()}
        onSave={Sinon.spy()}
        onUpdate={Sinon.spy()}
        onDelete={Sinon.spy()}
        {...props}
      />
    );
  }

  it('lists presets and marks the active one', () => {
    const { container } = renderMenu();
    fireEvent.click(container.querySelector('.view-presets-button'));

    const rows = container.querySelectorAll('.view-presets-row');
    expect(rows).to.have.lengthOf(2);
    expect(rows[0].classList.contains('x-active')).to.equal(false);
    expect(rows[1].classList.contains('x-active')).to.equal(true);
    expect(rows[1].querySelector('.view-presets-apply').textContent.trim())
      .to.equal('XC season');
  });

  it('applies, updates and deletes presets', () => {
    const onApply = Sinon.spy();
    const onUpdate = Sinon.spy();
    const onDelete = Sinon.spy();
    const { container } = renderMenu({ onApply, onUpdate, onDelete });

    fireEvent.click(container.querySelector('.view-presets-button'));
    fireEvent.click(container.querySelectorAll('.view-presets-apply')[0]);
    expect(onApply.calledOnceWithExactly('default')).to.equal(true);

    fireEvent.click(container.querySelector('.view-presets-button'));
    fireEvent.click(container.querySelectorAll('.view-presets-update')[0]);
    expect(onUpdate.calledOnceWithExactly('default')).to.equal(true);

    fireEvent.click(container.querySelector('.view-presets-button'));
    fireEvent.click(container.querySelectorAll('.view-presets-delete')[1]);
    expect(onDelete.calledOnceWithExactly('view-2')).to.equal(true);
  });

  it('saves the current view with an optional name', () => {
    const onSave = Sinon.spy();
    const { container } = renderMenu({ onSave });

    fireEvent.click(container.querySelector('.view-presets-button'));
    const input = container.querySelector('.view-presets-name');
    fireEvent.change(input, { target: { value: '  Spring thermals  ' } });
    fireEvent.click(container.querySelector('.view-presets-save-button'));

    expect(onSave.calledOnceWithExactly('Spring thermals')).to.equal(true);
    expect(container.querySelector('.view-presets-dropdown')).to.not.be.ok;

    fireEvent.click(container.querySelector('.view-presets-button'));
    fireEvent.click(container.querySelector('.view-presets-save-button'));
    expect(onSave.secondCall.calledWithExactly('')).to.equal(true);
  });

  it('aligns the dropdown away from the nearest viewport edge', () => {
    const { container } = renderMenu();
    const wrapper = container.querySelector('.view-presets');
    const button = container.querySelector('.view-presets-button');

    wrapper.getBoundingClientRect = () => ({
      left: 20, right: 100, top: 0, bottom: 30, width: 80, height: 30
    });
    fireEvent.click(button);
    expect(container.querySelector('.view-presets-dropdown').classList.contains('x-align-left'))
      .to.equal(true);

    fireEvent.click(button);
    wrapper.getBoundingClientRect = () => ({
      left: 900, right: 980, top: 0, bottom: 30, width: 80, height: 30
    });
    fireEvent.click(button);
    expect(container.querySelector('.view-presets-dropdown').classList.contains('x-align-right'))
      .to.equal(true);
  });

  it('closes on Escape and outside clicks', () => {
    const { container } = renderMenu();
    const button = container.querySelector('.view-presets-button');

    fireEvent.click(button);
    expect(container.querySelector('.view-presets-dropdown')).to.be.ok;
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.view-presets-dropdown')).to.not.be.ok;

    fireEvent.click(button);
    fireEvent.mouseDown(document.body);
    expect(container.querySelector('.view-presets-dropdown')).to.not.be.ok;
  });
});
