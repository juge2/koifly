/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React, { useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import MarkdownTextarea from '../../src/components/common/inputs/markdown-textarea';


describe('MarkdownTextarea component', () => {
  afterEach(cleanup);

  it('renders a formatting menu and updates the value through it', () => {
    let latestValue = '';

    const Wrapper = () => {
      const [value, setValue] = useState('hello');
      const handleChange = nextValue => {
        latestValue = nextValue;
        setValue(nextValue);
      };
      return <MarkdownTextarea id='note-input' value={value} onChange={handleChange}/>;
    };

    const { getByLabelText, container } = render(<Wrapper/>);
    const textarea = container.querySelector('#note-input');

    expect(getByLabelText('Bold')).to.be.ok;
    expect(getByLabelText('Link')).to.be.ok;
    expect(getByLabelText('Bulleted list')).to.be.ok;

    fireEvent.change(textarea, { target: { value: 'hello world' } });
    expect(latestValue).to.equal('hello world');

    textarea.setSelectionRange(6, 11);
    fireEvent.click(getByLabelText('Bold'));
    expect(latestValue).to.equal('hello **world**');
    expect(textarea.value).to.equal('hello **world**');
  });
});
