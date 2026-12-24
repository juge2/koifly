import { expect } from 'chai';
import { applyFlightListSummaries } from '../../src/server/helpers/flight-list-summaries';


describe('flight list summaries', () => {
  it('attaches media and notes summaries to visible flights', () => {
    const flights = [
      { id: 1, see: true },
      { id: 2, see: true },
      { id: 3, see: false }
    ];
    const mediaRecords = [
      { flightId: 1, caption: ' Landing ', sizeBytes: 1024 },
      { flightId: 1, caption: '', sizeBytes: 2048 },
      { flightId: 1, caption: 'Deleted', sizeBytes: 4096, see: false },
      { flightId: 3, caption: 'Hidden flight', sizeBytes: 1024 }
    ];
    const flightRecords = [
      {
        id: 1,
        notes: {
          version: 1,
          sections: [
            { title: 'Cloud street', text: 'Long glide' },
            { title: '', text: 'Only text' }
          ]
        }
      },
      {
        id: 3,
        notes: {
          version: 1,
          sections: [ { title: 'Hidden', text: 'Secret' } ]
        }
      }
    ];

    const result = applyFlightListSummaries(flights, mediaRecords, flightRecords);

    expect(result).to.equal(flights);
    expect(flights[0]).to.deep.include({
      mediaCount: 2,
      mediaSize: 3072,
      mediaCaptions: 'Landing',
      mediaCaptionsList: [ 'Landing' ],
      noteCount: 2,
      noteTitles: 'Cloud street',
      notesText: 'Cloud street\nLong glide\n\nOnly text',
      noteTitlesList: [ 'Cloud street' ],
      noteTextsList: ['Cloud street\nLong glide', 'Only text']
    });
    expect(flights[1]).to.deep.include({
      mediaCount: 0,
      mediaSize: 0,
      mediaCaptions: '',
      mediaCaptionsList: [],
      noteCount: 0,
      noteTitles: '',
      notesText: '',
      noteTitlesList: [],
      noteTextsList: []
    });
    expect(flights[2]).to.not.have.property('mediaCount');
    expect(flights[2]).to.not.have.property('noteCount');
  });
});
