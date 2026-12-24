import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import ErrorBoundary from '../../src/components/common/error-boundary';


function BrokenComponent() {
  throw new Error('broken view');
}


describe('ErrorBoundary component', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('renders a recoverable error screen instead of a blank page', () => {
    Sinon.stub(console, 'error');
    const { container } = render(
      <ErrorBoundary title='Charts unavailable'>
        <BrokenComponent/>
      </ErrorBoundary>
    );

    const errorBox = container.querySelector('.error-boundary');
    expect(Boolean(errorBox)).to.equal(true);
    expect(errorBox.textContent).to.contain('Charts unavailable');
    expect(errorBox.textContent).to.contain('Try again');
  });
});
