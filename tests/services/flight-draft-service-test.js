import { expect } from 'chai';
import FlightDraftService from '../../src/services/flight-draft-service';


describe('FlightDraftService', () => {
  afterEach(() => {
    FlightDraftService.clear();
  });

  const saveDraft = () => {
    FlightDraftService.save({
      pilotId: 7,
      item: {
        igc: 'B123',
        igcFileName: 'flight.igc',
        siteId: 0
      },
      takeoffCoords: '45.1 6.2',
      showNewSiteNotice: true,
      isSledRide: false
    });
  };

  it('keeps the IGC and form values for the same pilot', () => {
    saveDraft();

    const draft = FlightDraftService.get(7);

    expect(draft.item.igc).to.equal('B123');
    expect(draft.item.igcFileName).to.equal('flight.igc');
    expect(draft.takeoffCoords).to.equal('45.1 6.2');
    expect(draft.showNewSiteNotice).to.equal(true);
  });

  it('does not return a draft for another pilot', () => {
    saveDraft();

    expect(FlightDraftService.get(8)).to.equal(null);
  });

  it('selects the site created from the flight flow', () => {
    saveDraft();

    FlightDraftService.updateSite(42);

    const draft = FlightDraftService.get(7);
    expect(draft.item.siteId).to.equal('42');
    expect(draft.showNewSiteNotice).to.equal(false);
  });

  it('clears the draft', () => {
    saveDraft();
    FlightDraftService.clear();

    expect(FlightDraftService.get(7)).to.equal(null);
  });
});
