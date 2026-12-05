/* eslint-disable no-unused-expressions, no-undef, array-bracket-spacing */
'use strict';
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Chai from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
import TagsInput from '../../src/components/common/inputs/tags-input';

Chai.use(sinonChai);


describe('TagsInput component', () => {
  let onChange;

  const renderInput = (props = {}) => render(
    <TagsInput
      tags={[]}
      suggestions={[]}
      labelText='Tags:'
      inputName='tags'
      onChange={onChange}
      {...props}
    />
  );

  beforeEach(() => {
    onChange = Sinon.spy();
  });

  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('adds tags with Enter and comma', () => {
    const { container, rerender } = renderInput();
    let input = container.querySelector('.tags-input-control');

    fireEvent.change(input, { target: { value: 'coastal' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).to.have.been.calledWith('tags', [ 'coastal' ]);

    rerender(
      <TagsInput
        tags={[ 'coastal' ]}
        suggestions={[]}
        labelText='Tags:'
        inputName='tags'
        onChange={onChange}
      />
    );
    input = container.querySelector('.tags-input-control');

    fireEvent.change(input, { target: { value: 'holiday' } });
    fireEvent.keyDown(input, { key: ',' });
    expect(onChange).to.have.been.calledWith('tags', [ 'coastal', 'holiday' ]);
  });

  it('removes case-insensitive duplicates', () => {
    const { container } = renderInput({ tags: [ 'Coastal' ] });
    const input = container.querySelector('.tags-input-control');

    fireEvent.change(input, { target: { value: 'coastal' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).to.have.been.calledWith('tags', [ 'Coastal' ]);
  });

  it('removes the last tag with Backspace on an empty input', () => {
    const { container } = renderInput({ tags: [ 'coastal', 'holiday' ] });
    const input = container.querySelector('.tags-input-control');

    fireEvent.keyDown(input, { key: 'Backspace' });
    expect(onChange).to.have.been.calledWith('tags', [ 'coastal' ]);
  });

  it('removes a tag from its chip', () => {
    const { container } = renderInput({ tags: [ 'coastal', 'holiday' ] });

    fireEvent.click(container.querySelectorAll('.tags-input-chip-remove')[1]);
    expect(onChange).to.have.been.calledWith('tags', [ 'coastal' ]);
  });

  it('shows suggestions and adds one on click', () => {
    const { container } = renderInput({
      tags: [ 'coastal' ],
      suggestions: [ 'coastal', 'holiday', 'vol biv' ]
    });
    const input = container.querySelector('.tags-input-control');

    fireEvent.focus(input);
    const suggestions = Array.from(container.querySelectorAll('.tags-input-suggestion'))
      .map(item => item.textContent.trim());
    expect(suggestions).to.deep.equal([ 'holiday', 'vol biv' ]);

    fireEvent.mouseDown(container.querySelectorAll('.tags-input-suggestion')[0]);
    fireEvent.click(container.querySelectorAll('.tags-input-suggestion')[0]);
    expect(onChange).to.have.been.calledWith('tags', [ 'coastal', 'holiday' ]);
  });

  it('fuzzy-filters suggestions by the typed text', () => {
    const { container } = renderInput({
      suggestions: [ 'coastal', 'holiday', 'vol biv' ]
    });
    const input = container.querySelector('.tags-input-control');

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'coas' } });

    const suggestions = Array.from(container.querySelectorAll('.tags-input-suggestion'))
      .map(item => item.textContent.trim());
    expect(suggestions).to.deep.equal([ 'coastal' ]);
  });
});
