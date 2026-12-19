/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import CollapsibleSection from '../../src/components/common/section/collapsible-section';
import Sinon from 'sinon';
import uiStateService from '../../src/services/ui-state-service';


const createStorageMock = () => {
  const data = {};
  return {
    getItem: key => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
    removeItem: key => {
      delete data[key];
    }
  };
};


describe('CollapsibleSection component', () => {
  beforeEach(() => {
    uiStateService.reset();
    Object.defineProperty(window, 'localStorage', {
      value: createStorageMock(),
      configurable: true,
      writable: true
    });
  });

  afterEach(() => {
    cleanup();
    uiStateService.reset();
    Sinon.restore();
  });

  it('is expanded by default', () => {
    const { getByText } = render(
      <CollapsibleSection title='Thermals' sectionKey='thermals'>
        <div>Section content</div>
      </CollapsibleSection>
    );

    expect(getByText('Thermals')).to.be.ok;
    expect(getByText('Section content')).to.be.ok;
    expect(getByText('Thermals').closest('button').getAttribute('aria-expanded')).to.equal('true');
  });

  it('collapses the content and remembers it for the next render', () => {
    const { getByText, queryByText } = render(
      <CollapsibleSection title='Thermals' sectionKey='thermals'>
        <div>Section content</div>
      </CollapsibleSection>
    );

    fireEvent.click(getByText('Thermals'));

    expect(queryByText('Section content')).to.equal(null);
    expect(uiStateService.getSetting('flightSectionsCollapsed')).to.deep.equal({ thermals: true });

    cleanup();

    const secondRender = render(
      <CollapsibleSection title='Thermals' sectionKey='thermals'>
        <div>Section content</div>
      </CollapsibleSection>
    );

    expect(secondRender.queryByText('Section content')).to.equal(null);
    expect(secondRender.getByText('Thermals').closest('button').getAttribute('aria-expanded'))
      .to.equal('false');
  });

  it('keeps the section actions visible when collapsed', () => {
    const { getByText, queryByText } = render(
      <CollapsibleSection
        title='XC Score'
        sectionKey='xcScore'
        actions={<button type='button'>Explain</button>}
      >
        <div>Section content</div>
      </CollapsibleSection>
    );

    fireEvent.click(getByText('XC Score'));

    expect(queryByText('Section content')).to.equal(null);
    expect(getByText('Explain')).to.be.ok;
  });

  it('expands a previously collapsed section', () => {
    window.localStorage.setItem('koifly-flight-sections-collapsed', JSON.stringify({ circles: true }));

    const { getByText, queryByText } = render(
      <CollapsibleSection title='Circles' sectionKey='circles'>
        <div>Section content</div>
      </CollapsibleSection>
    );

    expect(queryByText('Section content')).to.equal(null);

    fireEvent.click(getByText('Circles'));

    expect(getByText('Section content')).to.be.ok;
    expect(uiStateService.getSetting('flightSectionsCollapsed').circles).to.equal(false);
  });

  it('supports optional drag-and-drop sorting props', () => {
    const calls = [];
    const { container, getByLabelText } = render(
      <CollapsibleSection
        title='Thermals'
        sectionKey='thermals'
        isDraggable={true}
        isDragging={false}
        isDropTarget={false}
        onDragStart={event => calls.push(['start', Boolean(event)])}
        onDragOver={event => calls.push(['over', Boolean(event)])}
        onDragLeave={event => calls.push(['leave', Boolean(event)])}
        onDrop={event => calls.push(['drop', Boolean(event)])}
        onDragEnd={event => calls.push(['end', Boolean(event)])}
      >
        <div>Section content</div>
      </CollapsibleSection>
    );

    const section = container.querySelector('.collapsible-section');
    const handle = getByLabelText('Drag to reorder Thermals');
    expect(handle).to.be.ok;
    const dataTransfer = { effectAllowed: '', dropEffect: '', setData: () => {} };
    fireEvent.dragStart(handle, { dataTransfer });
    fireEvent.dragOver(section, { dataTransfer });
    fireEvent.dragLeave(section);
    fireEvent.drop(section, { dataTransfer });
    fireEvent.dragEnd(handle, { dataTransfer });
    expect(calls).to.deep.equal([
      ['start', true],
      ['over', true],
      ['leave', true],
      ['drop', true],
      ['end', true]
    ]);
  });
});
