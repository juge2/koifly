import React from 'react';
import { arrayOf, func, object, oneOf } from 'prop-types';
import Altitude from '../../utils/altitude';
import Button from './buttons/button';
import dataService from '../../services/data-service';
import Modal from './modal';
import { normalizeTags } from '../../utils/tags';

require('./bulk-edit.less');


const VISIBILITY_OPTIONS = [
  { value: 'me', text: 'Me only' },
  { value: 'groups', text: 'Groups' },
  { value: 'public', text: 'Public' }
];
const SITE_VISIBILITY_OPTIONS = [
  { value: 'public', text: 'Public' },
  { value: 'private', text: 'Private' }
];
const GLIDER_CLASS_OPTIONS = [
  { value: '', text: 'No value' },
  { value: 'A', text: 'A' },
  { value: 'B', text: 'B' },
  { value: 'C', text: 'C' },
  { value: 'D', text: 'D' },
  { value: 'CCC', text: 'CCC' }
];
const GLIDER_TYPE_OPTIONS = [
  { value: 'Paraglider', text: 'Paraglider' },
  { value: 'Hang glider', text: 'Hang glider' }
];
const SITE_LAUNCH_OPTIONS = [
  { value: 'foot', text: 'Foot' },
  { value: 'winch', text: 'Winch' }
];


function buildFields(props) {
  if (props.dataType === 'flight') {
    return [
      {
        key: 'siteId',
        label: 'Site',
        type: 'select',
        options: [ { value: '', text: 'No site' } ].concat(props.siteOptions || [])
      },
      {
        key: 'gliderId',
        label: 'Glider',
        type: 'select',
        options: [ { value: '', text: 'No glider' } ].concat(props.gliderOptions || [])
      },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'time', label: 'Time', type: 'time' },
      { key: 'tags', label: 'Tags', type: 'tags' },
      { key: 'remarks', label: 'Remarks', type: 'textarea' },
      { key: 'visibility', label: 'Visibility', type: 'select', options: VISIBILITY_OPTIONS },
      { key: 'groups', label: 'Groups', type: 'groups' }
    ];
  }
  if (props.dataType === 'site') {
    return [
      { key: 'location', label: 'Location', type: 'text' },
      {
        key: 'launchAltitude',
        label: `Launch altitude (${Altitude.getUserAltitudeUnitShort()})`,
        type: 'number'
      },
      { key: 'launchType', label: 'Launch type', type: 'select', options: SITE_LAUNCH_OPTIONS },
      { key: 'visibility', label: 'Visibility', type: 'select', options: SITE_VISIBILITY_OPTIONS },
      { key: 'tags', label: 'Tags', type: 'tags' },
      { key: 'remarks', label: 'Remarks', type: 'textarea' }
    ];
  }
  return [
    { key: 'size', label: 'Size', type: 'text' },
    { key: 'enClass', label: 'EN class', type: 'select', options: GLIDER_CLASS_OPTIONS },
    { key: 'gliderType', label: 'Type', type: 'select', options: GLIDER_TYPE_OPTIONS },
    { key: 'manufacturer', label: 'Manufacturer', type: 'text' },
    { key: 'inspectionIntervalMonths', label: 'Inspection interval months', type: 'number' },
    { key: 'inspectionIntervalHours', label: 'Inspection interval hours', type: 'number' },
    { key: 'tags', label: 'Tags', type: 'tags' },
    { key: 'remarks', label: 'Remarks', type: 'textarea' }
  ];
}


function getDefaultValue(field) {
  if (field.type === 'select') {
    return field.options.length ? field.options[0].value : '';
  }
  return '';
}


function getTypeLabel(dataType) {
  if (dataType === 'flight') {
    return 'flight';
  }
  return dataType;
}


export default class BulkEditModal extends React.Component {
  constructor(props) {
    super(props);
    const fields = buildFields(props);
    const field = fields[0];
    this.state = {
      fields,
      fieldKey: field.key,
      value: getDefaultValue(field),
      tagMode: 'replace',
      groupIds: (props.groups || []).map(group => Number(group.id)),
      isProcessing: false,
      error: null
    };

    this.handleFieldChange = this.handleFieldChange.bind(this);
    this.handleValueChange = this.handleValueChange.bind(this);
    this.handleTagModeChange = this.handleTagModeChange.bind(this);
    this.handleGroupToggle = this.handleGroupToggle.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
  }

  handleFieldChange(event) {
    const fieldKey = event.target.value;
    const field = this.state.fields.find(item => item.key === fieldKey);
    this.setState({
      fieldKey,
      value: getDefaultValue(field),
      error: null
    });
  }

  handleValueChange(event) {
    this.setState({ value: event.target.value, error: null });
  }

  handleTagModeChange(event) {
    this.setState({ tagMode: event.target.value, error: null });
  }

  handleGroupToggle(groupId, event) {
    const numericId = Number(groupId);
    const selected = this.state.groupIds.slice();
    const index = selected.indexOf(numericId);
    if (event.target.checked && index === -1) {
      selected.push(numericId);
    } else if (!event.target.checked && index !== -1) {
      selected.splice(index, 1);
    }
    this.setState({ groupIds: selected, error: null });
  }

  handleSubmit(event) {
    if (event) {
      event.preventDefault();
    }
    if (this.state.isProcessing) {
      return;
    }

    const ids = this.props.selectedRows.map(row => row.id);
    let payload;
    try {
      if (this.props.mode === 'delete') {
        payload = {
          dataType: this.props.dataType,
          operation: 'delete',
          ids
        };
      } else {
        payload = {
          dataType: this.props.dataType,
          operation: 'update',
          ids,
          changes: this.buildChanges()
        };
      }
    } catch (error) {
      this.setState({ error: error.message });
      return;
    }

    this.setState({ isProcessing: true, error: null });
    dataService.bulkSave(payload)
      .then(response => {
        this.setState({ isProcessing: false });
        this.props.onCompleted(response);
      })
      .catch(error => {
        this.setState({
          isProcessing: false,
          error: error && error.message ? error.message : 'Bulk operation failed'
        });
      });
  }

  buildChanges() {
    const { fieldKey, value, tagMode, groupIds } = this.state;
    const { dataType } = this.props;

    if (fieldKey === 'tags') {
      return {
        field: 'tags',
        mode: tagMode,
        value: normalizeTags(value)
      };
    }
    if (fieldKey === 'groups') {
      if (!groupIds.length) {
        throw new Error('Select at least one group');
      }
      return { field: 'groupIds', value: groupIds };
    }
    if (fieldKey === 'visibility' && dataType === 'flight' && value === 'groups') {
      if (!groupIds.length) {
        throw new Error('Select at least one group');
      }
      return { field: 'visibility', value, groupIds };
    }
    if (fieldKey === 'siteId' || fieldKey === 'gliderId') {
      return {
        field: fieldKey,
        value: value === '' ? null : Number(value)
      };
    }
    if (dataType === 'site' && fieldKey === 'launchAltitude') {
      const altitude = Number(value);
      if (value === '' || !Number.isFinite(altitude)) {
        throw new Error('Launch altitude must be a number');
      }
      return {
        field: fieldKey,
        value: Altitude.convertAltitudeToMeters(altitude, Altitude.getUserAltitudeUnit())
      };
    }
    if (fieldKey === 'inspectionIntervalMonths' || fieldKey === 'inspectionIntervalHours') {
      return { field: fieldKey, value: Number(value) };
    }
    return { field: fieldKey, value };
  }

  getSubmitCaption() {
    if (this.state.isProcessing) {
      return 'Processing...';
    }
    const count = this.props.selectedRows.length;
    if (this.props.mode === 'delete') {
      return `Delete ${count}`;
    }
    return `Apply to ${count}`;
  }

  getTagModeHint() {
    if (this.state.tagMode === 'add') {
      return 'Adds these tags to each selected item without removing existing tags.';
    }
    if (this.state.tagMode === 'remove') {
      return 'Removes these tags from each selected item.';
    }
    return 'Replaces all existing tags on each selected item with these tags.';
  }

  getSelectedField() {
    return this.state.fields.find(field => field.key === this.state.fieldKey) || this.state.fields[0];
  }

  renderGroups() {
    const groups = this.props.groups || [];
    if (!groups.length) {
      return <div className='bulk-edit-empty'>No groups available.</div>;
    }
    const allSelected = groups.every(group => (
      this.state.groupIds.indexOf(Number(group.id)) !== -1
    ));
    return (
      <div className='bulk-edit-groups'>
        <label className='bulk-edit-group-option'>
          <input
            type='checkbox'
            checked={allSelected}
            disabled={this.state.isProcessing}
            onChange={event => {
              this.setState({
                groupIds: event.target.checked
                  ? groups.map(group => Number(group.id))
                  : [],
                error: null
              });
            }}
          />
          <span>Select all</span>
        </label>
        {groups.map(group => (
          <label key={group.id} className='bulk-edit-group-option'>
            <input
              type='checkbox'
              checked={this.state.groupIds.indexOf(Number(group.id)) !== -1}
              disabled={this.state.isProcessing}
              onChange={event => this.handleGroupToggle(group.id, event)}
            />
            <span>{group.name}</span>
          </label>
        ))}
      </div>
    );
  }

  renderValueField() {
    const field = this.getSelectedField();
    const disabled = this.state.isProcessing;

    if (field.type === 'select') {
      return (
        <select
          className='bulk-edit-input'
          value={this.state.value}
          disabled={disabled}
          onChange={this.handleValueChange}
        >
          {field.options.map(option => (
            <option key={String(option.value)} value={option.value}>{option.text}</option>
          ))}
        </select>
      );
    }
    if (field.type === 'textarea') {
      return (
        <textarea
          className='bulk-edit-input bulk-edit-textarea'
          value={this.state.value}
          disabled={disabled}
          onChange={this.handleValueChange}
        />
      );
    }
    if (field.type === 'tags') {
      return (
        <div className='bulk-edit-tags'>
          <select
            className='bulk-edit-input bulk-edit-tag-mode'
            value={this.state.tagMode}
            disabled={disabled}
            onChange={this.handleTagModeChange}
          >
            <option value='replace'>Set tags (replace all)</option>
            <option value='add'>Add tags</option>
            <option value='remove'>Remove tags</option>
          </select>
          <input
            type='text'
            className='bulk-edit-input'
            value={this.state.value}
            placeholder='tag1, tag2'
            disabled={disabled}
            onChange={this.handleValueChange}
          />
          <div className='bulk-edit-hint'>{this.getTagModeHint()}</div>
        </div>
      );
    }
    if (field.type === 'groups' ||
      (field.key === 'visibility' && this.props.dataType === 'flight' && this.state.value === 'groups')
    ) {
      return this.renderGroups();
    }

    return (
      <input
        className='bulk-edit-input'
        type={field.type}
        value={this.state.value}
        disabled={disabled}
        onChange={this.handleValueChange}
      />
    );
  }

  renderDeleteMessage() {
    const count = this.props.selectedRows.length;
    const type = getTypeLabel(this.props.dataType);
    let consequence = '';
    if (this.props.dataType === 'flight') {
      consequence = ' Their media and sharing links will be removed.';
    } else if (this.props.dataType === 'site') {
      consequence = ' Flights using these sites will be left without a site reference.';
    } else {
      consequence = ' Flights using these gliders will be left without a glider reference.';
    }
    return (
      <div className='bulk-edit-delete-message'>
        <p>Delete {count} {type}{count === 1 ? '' : 's'}?{consequence}</p>
        <p>This cannot be undone.</p>
      </div>
    );
  }

  render() {
    const isDelete = this.props.mode === 'delete';
    const field = this.getSelectedField();
    const type = getTypeLabel(this.props.dataType);
    const title = isDelete
      ? `Delete selected ${type}s`
      : `Bulk edit ${type}s`;

    return (
      <Modal title={title} onClose={this.state.isProcessing ? () => {} : this.props.onClose}>
        <form className='bulk-edit-form' onSubmit={this.handleSubmit}>
          {isDelete ? this.renderDeleteMessage() : (
            <React.Fragment>
              <div className='bulk-edit-field'>
                <label htmlFor='bulk-edit-field'>Attribute</label>
                <select
                  id='bulk-edit-field'
                  className='bulk-edit-input'
                  value={this.state.fieldKey}
                  disabled={this.state.isProcessing}
                  onChange={this.handleFieldChange}
                >
                  {this.state.fields.map(item => (
                    <option key={item.key} value={item.key}>{item.label}</option>
                  ))}
                </select>
              </div>
              <div className='bulk-edit-field'>
                <label>{field.label}</label>
                {this.renderValueField()}
              </div>
            </React.Fragment>
          )}
          {this.state.error && (
            <div className='bulk-edit-error' role='alert'>{this.state.error}</div>
          )}
          <div className='bulk-edit-footer'>
            <Button
              caption='Cancel'
              buttonStyle='secondary'
              isSmall={true}
              isFitContent={true}
              isAllScreens={true}
              isEnabled={!this.state.isProcessing}
              onClick={this.props.onClose}
            />
            <Button
              caption={this.getSubmitCaption()}
              buttonStyle={isDelete ? 'warning' : 'primary'}
              isSmall={true}
              isFitContent={true}
              isAllScreens={true}
              isEnabled={!this.state.isProcessing}
              onClick={this.handleSubmit}
            />
          </div>
        </form>
      </Modal>
    );
  }
}


BulkEditModal.propTypes = {
  dataType: oneOf(['flight', 'site', 'glider']).isRequired,
  mode: oneOf(['edit', 'delete']).isRequired,
  selectedRows: arrayOf(object).isRequired,
  // eslint-disable-next-line react/no-unused-prop-types
  siteOptions: arrayOf(object),
  // eslint-disable-next-line react/no-unused-prop-types
  gliderOptions: arrayOf(object),
  groups: arrayOf(object),
  onClose: func.isRequired,
  onCompleted: func.isRequired
};
