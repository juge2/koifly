/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Chai from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
import TextEntriesValue from '../../src/components/common/text-entries-value';

Chai.use(sinonChai);


describe('TextEntriesValue component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('renders a placeholder when there are no entries', () => {
    const { container } = render(<TextEntriesValue entries={[]} />);
    expect(container.textContent).to.equal('—');
  });

  it('renders numbered entries with line breaks preserved', () => {
    const { container } = render(
      <TextEntriesValue
        entries={['Cloud street\nLong glide', 'Landing']}
      />
    );

    const entries = container.querySelectorAll('.text-entries-entry');
    expect(entries).to.have.lengthOf(2);
    expect(entries[0].textContent).to.equal('1. Cloud street\nLong glide');
    expect(entries[1].textContent).to.equal('2. Landing');
  });

  it('truncates long entries and expands or collapses a single entry', () => {
    const longEntry = 'a'.repeat(120);
    const otherLongEntry = 'b'.repeat(120);
    const onRowClick = Sinon.spy();
    const { container } = render(
      <div onClick={onRowClick}>
        <TextEntriesValue entries={[longEntry, otherLongEntry]} />
      </div>
    );

    const entries = container.querySelectorAll('.text-entries-entry');
    expect(entries[0].querySelector('.text-entries-text').textContent)
      .to.equal('a'.repeat(80));
    expect(entries[1].querySelector('.text-entries-text').textContent)
      .to.equal('b'.repeat(80));

    const moreButtons = container.querySelectorAll('.text-entries-more');
    expect(moreButtons).to.have.lengthOf(2);

    fireEvent.click(moreButtons[0]);

    expect(onRowClick).to.not.have.been.called;
    expect(entries[0].querySelector('.text-entries-text').textContent)
      .to.equal(longEntry);
    expect(entries[0].querySelector('.text-entries-less')).to.be.ok;
    expect(entries[1].querySelector('.text-entries-text').textContent)
      .to.equal('b'.repeat(80));
    expect(entries[1].querySelector('.text-entries-more')).to.be.ok;

    fireEvent.click(entries[0].querySelector('.text-entries-less'));

    expect(entries[0].querySelector('.text-entries-text').textContent)
      .to.equal('a'.repeat(80));
    expect(entries[0].querySelector('.text-entries-more')).to.be.ok;
  });

  it('reveals the filter match with surrounding context in matching entries', () => {
    const matchingEntry = `${'A'.repeat(100)}NEEDLE${'B'.repeat(100)}`;
    const otherEntry = 'C'.repeat(120);
    const { container } = render(
      <TextEntriesValue
        entries={[matchingEntry, otherEntry]}
        filterValue='  needle '
      />
    );

    const entries = container.querySelectorAll('.text-entries-entry');
    expect(entries[0].querySelector('.text-entries-cut').textContent).to.equal('…');
    expect(entries[0].querySelector('.text-entries-text').textContent)
      .to.equal(`${'A'.repeat(30)}NEEDLE${'B'.repeat(30)}`);
    expect(entries[0].querySelector('.text-entries-more')).to.be.ok;

    expect(entries[1].querySelector('.text-entries-text').textContent)
      .to.equal('C'.repeat(80));
    expect(entries[1].querySelector('.text-entries-more')).to.be.ok;
  });

  it('reveals the whole entry when the filter match is near its end', () => {
    const matchingEntry = `${'A'.repeat(100)}NEEDLE${'B'.repeat(10)}`;
    const { container } = render(
      <TextEntriesValue
        entries={[ matchingEntry ]}
        filterValue='needle'
      />
    );

    const entry = container.querySelector('.text-entries-entry');
    expect(entry.querySelector('.text-entries-text').textContent)
      .to.equal(`${'A'.repeat(30)}NEEDLE${'B'.repeat(10)}`);
    expect(entry.querySelector('.text-entries-cut')).to.be.ok;
    expect(entry.querySelector('.text-entries-more')).to.be.ok;
  });

  it('falls back to a normal excerpt when no entry matches the filter', () => {
    const { container } = render(
      <TextEntriesValue
        entries={[ 'Cloud street\nLong glide' ]}
        filterValue='street long'
      />
    );

    expect(container.querySelector('.text-entries-text').textContent)
      .to.equal('Cloud street\nLong glide');
  });

  it('can render entries without numbering', () => {
    const { container } = render(
      <TextEntriesValue entries={['First', 'Second']} isNumbered={false} />
    );

    const entries = container.querySelectorAll('.text-entries-entry');
    expect(entries[0].textContent).to.equal('First');
    expect(entries[1].textContent).to.equal('Second');
  });
});
