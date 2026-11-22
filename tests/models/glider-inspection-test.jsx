/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import Sinon from 'sinon';
import GliderModel from '../../src/models/glider';
import GliderInspectionModel from '../../src/models/glider-inspection';
import Util from '../../src/utils/util';


describe('glider inspection status', () => {
  const HOUR = 60;

  afterEach(() => {
    Sinon.restore();
  });

  const stubInspections = inspections => {
    Sinon.stub(GliderInspectionModel, 'getInspectionsForGlider').returns(inspections);
  };

  it('adds months and clamps the day to the end of the target month', () => {
    expect(Util.addMonths('2024-01-31', 1)).to.equal('2024-02-29');
    expect(Util.addMonths('2024-03-31', -1)).to.equal('2024-02-29');
  });

  it('is not due for a glider without inspections below the airtime limit', () => {
    stubInspections([]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 100 * HOUR);

    expect(status.inspectionDue).to.equal(false);
    expect(status.lastInspection).to.equal(null);
    expect(status.nextDueDate).to.equal(null);
    expect(status.airtimeSinceInspection).to.equal(100 * HOUR);
  });

  it('is due by airtime when there are no inspections and the limit is reached', () => {
    stubInspections([]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 160 * HOUR);

    expect(status.dueByAirtime).to.equal(true);
    expect(status.inspectionDue).to.equal(true);
    expect(status.inspectionDueReason).to.contain('no inspection is recorded');
  });

  it('is due by date after the interval from the last inspection', () => {
    const inspectionDate = Util.addMonths(Util.today(), -24);
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: inspectionDate,
      airtimeAtInspection: 0
    } ]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 10 * HOUR);

    expect(status.dueByDate).to.equal(true);
    expect(status.inspectionDue).to.equal(true);
    expect(status.lastInspection.formattedDate).to.equal(Util.formatDate(inspectionDate));
  });

  it('uses the airtime since the last inspection', () => {
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: Util.addMonths(Util.today(), -6),
      airtimeAtInspection: 200 * HOUR
    } ]);

    const notDue = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 300 * HOUR);
    const due = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 360 * HOUR);

    expect(notDue.airtimeSinceInspection).to.equal(100 * HOUR);
    expect(notDue.inspectionDue).to.equal(false);
    expect(due.airtimeSinceInspection).to.equal(160 * HOUR);
    expect(due.dueByAirtime).to.equal(true);
  });

  it('uses custom inspection intervals', () => {
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: Util.addMonths(Util.today(), -7),
      airtimeAtInspection: 0
    } ]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 6, inspectionIntervalHours: 50 }, 10 * HOUR);

    expect(status.inspectionIntervalMonths).to.equal(6);
    expect(status.inspectionIntervalHours).to.equal(50);
    expect(status.dueByDate).to.equal(true);
    expect(status.dueByAirtime).to.equal(false);
  });
});
