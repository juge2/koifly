import React from 'react';
import { expect } from 'chai';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FlightXcAnalysis from '../../src/components/flight-views/flight-xc-analysis';


function renderAnalysis(props) {
  return render(
    <MemoryRouter>
      <FlightXcAnalysis
        onSelectProfile={() => {}}
        {...props}
      />
    </MemoryRouter>
  );
}


describe('FlightXcAnalysis XC calculation state', () => {
  it('shows a calculating message while background scoring is pending', () => {
    const { container } = renderAnalysis({
      profiles: null,
      isCalculating: true
    });
    expect(container.textContent).to.contain('Calculating XC scores');
  });

  it('shows unavailable when no profiles exist and scoring is not running', () => {
    const { container } = renderAnalysis({
      profiles: [],
      isCalculating: false
    });
    expect(container.textContent).to.contain('XC score is not available for this flight.');
  });
});
