/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import CollapsibleSection from '../../src/components/common/section/collapsible-section';


const STORAGE_KEY = 'koifly-flight-sections-collapsed';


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
    Object.defineProperty(window, 'localStorage', {
      value: createStorageMock(),
      configurable: true,
      writable: true
    });
  });

  afterEach(cleanup);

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
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY))).to.deep.equal({ thermals: true });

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
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ circles: true }));

    const { getByText, queryByText } = render(
      <CollapsibleSection title='Circles' sectionKey='circles'>
        <div>Section content</div>
      </CollapsibleSection>
    );

    expect(queryByText('Section content')).to.equal(null);

    fireEvent.click(getByText('Circles'));

    expect(getByText('Section content')).to.be.ok;
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).circles).to.equal(false);
  });
});
