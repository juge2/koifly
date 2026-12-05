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
    expect(status.inspectionWarning).to.equal(false);
    expect(status.inspectionStatus).to.equal('ok');
    expect(status.lastInspection).to.equal(null);
    expect(status.nextDueDate).to.equal(null);
    expect(status.airtimeSinceInspection).to.equal(100 * HOUR);
  });

  it('warns three months before the date limit', () => {
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: Util.addMonths(Util.today(), -21),
      airtimeAtInspection: 0
    } ]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 10 * HOUR);

    expect(status.inspectionDue).to.equal(false);
    expect(status.inspectionWarning).to.equal(true);
    expect(status.inspectionStatus).to.equal('warning');
    expect(status.dueSoonByDate).to.equal(true);
    expect(status.inspectionWarningReason).to.contain('time limit approaching');
    expect(status.inspectionSignature).to.contain(':warning');
  });

  it('does not warn more than three months before the date limit', () => {
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: Util.addMonths(Util.today(), -20),
      airtimeAtInspection: 0
    } ]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 10 * HOUR);

    expect(status.inspectionDue).to.equal(false);
    expect(status.inspectionWarning).to.equal(false);
    expect(status.inspectionStatus).to.equal('ok');
  });

  it('warns when 20 hours of airtime are left', () => {
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: Util.today(),
      airtimeAtInspection: 0
    } ]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 130 * HOUR);

    expect(status.inspectionDue).to.equal(false);
    expect(status.inspectionWarning).to.equal(true);
    expect(status.dueSoonByAirtime).to.equal(true);
    expect(status.airtimeUntilDue).to.equal(20 * HOUR);
    expect(status.inspectionWarningReason).to.contain('airtime limit approaching');
  });

  it('does not warn when more than 20 hours of airtime are left', () => {
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: Util.today(),
      airtimeAtInspection: 0
    } ]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 129 * HOUR);

    expect(status.inspectionWarning).to.equal(false);
    expect(status.airtimeUntilDue).to.equal(21 * HOUR);
  });

  it('reports due instead of warning when the limit is exceeded', () => {
    stubInspections([ {
      id: 10,
      gliderId: 1,
      date: Util.addMonths(Util.today(), -24),
      airtimeAtInspection: 0
    } ]);

    const status = GliderModel.getInspectionStatus({ id: 1, inspectionIntervalMonths: 24, inspectionIntervalHours: 150 }, 160 * HOUR);

    expect(status.inspectionDue).to.equal(true);
    expect(status.inspectionWarning).to.equal(false);
    expect(status.inspectionStatus).to.equal('due');
    expect(status.inspectionDueReason).to.contain('time limit exceeded');
    expect(status.inspectionDueReason).to.contain('airtime limit exceeded');
    expect(status.inspectionSignature).to.contain(':due');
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
