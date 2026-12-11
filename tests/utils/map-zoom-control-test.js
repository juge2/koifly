/* eslint-disable no-unused-expressions, no-undef */
import Chai, { expect } from 'chai';
import Sinon from 'sinon';
import sinonChai from 'sinon-chai';
import createZoomControl from '../../src/components/common/maps/map-zoom-control';

Chai.use(sinonChai);


describe('createZoomControl', () => {
  it('builds a shared map widget with zoom in and zoom out buttons', () => {
    const control = createZoomControl({ onZoomIn: Sinon.spy(), onZoomOut: Sinon.spy() });
    const buttons = Array.from(control.querySelectorAll('button'));

    expect(control.className).to.contain('map-widget-pill');
    expect(control.className).to.contain('map-zoom-control');
    expect(buttons).to.have.length(2);
    expect(buttons[0].textContent).to.equal('+');
    expect(buttons[0].getAttribute('aria-label')).to.equal('Zoom in');
    expect(buttons[1].textContent).to.equal('−');
    expect(buttons[1].getAttribute('aria-label')).to.equal('Zoom out');
  });

  it('calls the handlers on click', () => {
    const onZoomIn = Sinon.spy();
    const onZoomOut = Sinon.spy();
    const control = createZoomControl({ onZoomIn, onZoomOut });
    const buttons = Array.from(control.querySelectorAll('button'));

    buttons[0].click();
    buttons[1].click();

    expect(onZoomIn).to.have.been.calledOnce;
    expect(onZoomOut).to.have.been.calledOnce;
  });
});
