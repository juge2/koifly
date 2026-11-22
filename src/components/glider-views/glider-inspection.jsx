import React from 'react';
import { object } from 'prop-types';
import dataService from '../../services/data-service';
import GliderInspectionModel from '../../models/glider-inspection';
import Modal from '../common/modal';
import RowContent from '../common/section/row-content';
import SectionRow from '../common/section/section-row';
import SectionTitle from '../common/section/section-title';
import Util from '../../utils/util';

require('./glider-inspection.less');


export default class GliderInspection extends React.Component {
  constructor() {
    super();
    this.state = {
      isModalOpen: false,
      editingInspection: null,
      form: {
        date: Util.today(),
        company: '',
        notes: ''
      },
      formError: null,
      isSaving: false,
      deletingInspectionId: null
    };

    this.handleOpenAdd = this.handleOpenAdd.bind(this);
    this.handleOpenEdit = this.handleOpenEdit.bind(this);
    this.handleCloseModal = this.handleCloseModal.bind(this);
    this.handleFormChange = this.handleFormChange.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
    this.handleDelete = this.handleDelete.bind(this);
  }

  handleOpenAdd() {
    this.setState({
      isModalOpen: true,
      editingInspection: null,
      form: {
        date: Util.today(),
        company: '',
        notes: ''
      },
      formError: null
    });
  }

  handleOpenEdit(inspection) {
    this.setState({
      isModalOpen: true,
      editingInspection: inspection,
      form: {
        date: inspection.date,
        company: inspection.company || '',
        notes: inspection.notes || ''
      },
      formError: null
    });
  }

  handleCloseModal() {
    if (this.state.isSaving) {
      return;
    }
    this.setState({ isModalOpen: false, editingInspection: null, formError: null });
  }

  handleFormChange(field, value) {
    this.setState(prev => ({
      form: Object.assign({}, prev.form, { [field]: value }),
      formError: null
    }));
  }

  handleSubmit(event) {
    if (event) {
      event.preventDefault();
    }

    const { form, editingInspection } = this.state;
    const glider = this.props.glider;

    if (!Util.isRightDateFormat(form.date)) {
      this.setState({ formError: 'Please enter a valid inspection date.' });
      return;
    }

    this.setState({ isSaving: true });

    GliderInspectionModel
      .saveItem({
        id: editingInspection ? editingInspection.id : undefined,
        gliderId: glider.id,
        date: form.date,
        company: form.company,
        notes: form.notes
      })
      .then(() => {
        this.setState({
          isModalOpen: false,
          editingInspection: null,
          isSaving: false,
          formError: null
        });
      })
      .catch(error => {
        this.setState({
          isSaving: false,
          formError: error.message || 'Could not save the inspection record.'
        });
      });
  }

  handleDelete(inspection) {
    if (!window.confirm('Delete this inspection record?')) {
      return;
    }

    this.setState({ deletingInspectionId: inspection.id });

    GliderInspectionModel
      .deleteItem(inspection)
      .then(() => this.setState({ deletingInspectionId: null }))
      .catch(error => {
        this.setState({ deletingInspectionId: null });
        window.alert(error.message || 'Could not delete the inspection record.');
      });
  }

  isOwnGlider() {
    return this.props.glider.pilotId === dataService.store.pilot.id;
  }

  renderMetrics() {
    const glider = this.props.glider;
    const inspection = glider.inspection;
    const remainingMinutes = Math.max(
      0,
      inspection.inspectionIntervalMinutes - inspection.airtimeSinceInspection
    );

    return (
      <div className='glider-inspection-metrics'>
        <SectionRow>
          <RowContent
            label='Last inspection:'
            value={inspection.lastInspection ? inspection.lastInspection.formattedDate : 'No inspection recorded'}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Next due date:'
            value={(
              <span>
                {inspection.nextDueDate ? Util.formatDate(inspection.nextDueDate) : '—'}
                {inspection.dueByDate && (
                  <span className='glider-inspection-limit-note'> — Time limit exceeded.</span>
                )}
              </span>
            )}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Airtime since inspection:'
            value={`${Util.formatTime(inspection.airtimeSinceInspection)} of ${inspection.inspectionIntervalHours} h`}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Airtime remaining:'
            value={(
              <span>
                {Util.formatTime(remainingMinutes)}
                {inspection.dueByAirtime && (
                  <span className='glider-inspection-limit-note'> — Airtime limit exceeded.</span>
                )}
              </span>
            )}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Inspection interval:'
            value={`Every ${inspection.inspectionIntervalMonths} months / ${inspection.inspectionIntervalHours} h`}
          />
        </SectionRow>
      </div>
    );
  }

  renderInspections() {
    const glider = this.props.glider;
    const inspections = glider.inspection.inspections;
    const canEdit = this.isOwnGlider();

    if (!inspections.length) {
      return <div className='glider-inspection-empty'>No inspection records.</div>;
    }

    return (
      <div className='glider-inspection-table-wrapper'>
        <table className='glider-inspection-table'>
          <thead>
            <tr>
              <th>Date</th>
              <th>Company</th>
              <th>Airtime</th>
              <th>Notes</th>
              {canEdit && <th/>}
            </tr>
          </thead>
          <tbody>
            {inspections.map(inspection => (
              <tr key={inspection.id}>
                <td>{inspection.formattedDate}</td>
                <td>{Util.formatText(inspection.company)}</td>
                <td>{inspection.formattedAirtimeAtInspection}</td>
                <td className='glider-inspection-notes'>{Util.formatText(inspection.notes)}</td>
                {canEdit && (
                  <td className='glider-inspection-actions'>
                    <button
                      type='button'
                      className='glider-inspection-action'
                      onClick={() => this.handleOpenEdit(inspection)}
                    >
                      Edit
                    </button>
                    <button
                      type='button'
                      className='glider-inspection-action x-warning'
                      disabled={this.state.deletingInspectionId === inspection.id}
                      onClick={() => this.handleDelete(inspection)}
                    >
                      {this.state.deletingInspectionId === inspection.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  renderModal() {
    const { form, formError, isSaving, editingInspection } = this.state;

    return (
      <Modal
        title={editingInspection ? 'Edit inspection record' : 'Add inspection record'}
        onClose={this.handleCloseModal}
      >
        <form className='glider-inspection-form' onSubmit={this.handleSubmit}>
          <label>
            Date*
            <input
              type='date'
              value={form.date}
              onChange={event => this.handleFormChange('date', event.target.value)}
            />
          </label>

          <label>
            Inspection company
            <input
              type='text'
              maxLength='100'
              value={form.company}
              onChange={event => this.handleFormChange('company', event.target.value)}
            />
          </label>

          <label>
            Notes
            <textarea
              rows='4'
              maxLength='10000'
              value={form.notes}
              onChange={event => this.handleFormChange('notes', event.target.value)}
            />
          </label>

          {formError && <div className='glider-inspection-form-error'>{formError}</div>}

          <div className='glider-inspection-form-actions'>
            <button type='button' className='glider-inspection-form-button' onClick={this.handleCloseModal}>
              Cancel
            </button>
            <button type='submit' className='glider-inspection-form-button x-primary' disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  render() {
    const canEdit = this.isOwnGlider();

    return (
      <div className='glider-inspection'>
        <div className='glider-inspection-header'>
          <SectionTitle isSubtitle={true}>Inspection</SectionTitle>
          {canEdit && (
            <button type='button' className='glider-inspection-add' onClick={this.handleOpenAdd}>
              Add inspection record
            </button>
          )}
        </div>

        {this.renderMetrics()}

        <div className='glider-inspections'>
          <div className='glider-inspections-title'>Inspection history</div>
          {this.renderInspections()}
        </div>

        {canEdit && this.state.isModalOpen && this.renderModal()}
      </div>
    );
  }
}


GliderInspection.propTypes = {
  glider: object.isRequired
};
