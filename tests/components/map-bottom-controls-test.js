import { expect } from 'chai';
import Sinon from 'sinon';
import createMapBottomControls from '../../src/components/common/maps/google-bottom-controls';


describe('createMapBottomControls', () => {
  it('renders a custom list of map styles and reports changes', () => {
    const onMapTypeChange = Sinon.spy();
    const mapTypes = [
      { value: 'map', label: 'Map' },
      { value: 'topo', label: 'Topo' },
      { value: 'satellite', label: 'Satellite' }
    ];
    const controls = createMapBottomControls({
      mapType: 'topo',
      mapTypes,
      onMapTypeChange,
      onToggleFullscreen: Sinon.spy()
    });
    const options = Array.from(controls.select.options);

    expect(options.map(option => option.value)).to.deep.equal(['map', 'topo', 'satellite']);
    expect(options.map(option => option.textContent)).to.deep.equal(['Map', 'Topo', 'Satellite']);
    expect(controls.select.value).to.equal('topo');

    controls.select.value = 'satellite';
    controls.select.dispatchEvent(new Event('change'));
    expect(onMapTypeChange.calledOnceWithExactly('satellite')).to.equal(true);
  });
});
