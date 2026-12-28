import React from 'react';
import { func, object } from 'prop-types';
import Button from '../common/buttons/button';
import GroupModel from '../../models/group';
import Label from '../common/section/label';
import Modal from '../common/modal';
import Notice from '../common/notice/notice';
import TextInput from '../common/inputs/text-input';
import Util from '../../utils/util';

require('./group-views.less');


export default class GroupEditModal extends React.Component {
  constructor(props) {
    super(props);
    const group = props.group;
    this.state = {
      name: group ? group.name || '' : '',
      description: group ? group.description || '' : '',
      error: null,
      isSaving: false
    };

    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleDescriptionChange = this.handleDescriptionChange.bind(this);
    this.handleSave = this.handleSave.bind(this);
  }

  handleInputChange(inputName, value) {
    this.setState({ [inputName]: value, error: null });
  }

  handleDescriptionChange(event) {
    this.setState({ description: event.target.value, error: null });
  }

  handleSave(event) {
    if (event) {
      event.preventDefault();
    }
    if (this.state.isSaving) {
      return;
    }

    const name = this.state.name.trim();
    const description = this.state.description.trim();
    if (Util.isEmptyString(name)) {
      this.setState({ error: { message: 'Group name is required' } });
      return;
    }

    this.setState({ isSaving: true, error: null });
    const groupId = this.props.group && this.props.group.id;
    const request = groupId
      ? GroupModel.updateGroup(groupId, name, description)
      : GroupModel.createGroup(name, description);

    request
      .then(response => {
        this.setState({ isSaving: false });
        this.props.onSaved(response);
      })
      .catch(error => {
        this.setState({ isSaving: false, error });
      });
  }

  render() {
    const isEdit = Boolean(this.props.group && this.props.group.id);
    return (
      <Modal
        title={isEdit ? 'Edit group' : 'Create group'}
        onClose={this.props.onClose}
      >
        <form onSubmit={this.handleSave}>
          {this.state.error && (
            <Notice type='error' text={this.state.error.message} isScrollToTopEnabled={false}/>
          )}

          <div className='group-form'>
            <TextInput
              inputValue={this.state.name}
              labelText='Name:'
              inputName='name'
              onChange={this.handleInputChange}
            />

            <div className='group-form-description'>
              <Label>Description:</Label>
              <textarea
                className='group-textarea'
                value={this.state.description}
                rows={4}
                maxLength={2000}
                onChange={this.handleDescriptionChange}
              />
            </div>

            <div className='group-modal-actions'>
              <Button
                caption='Cancel'
                buttonStyle='secondary'
                isFitContent={true}
                isAllScreens={true}
                onClick={this.props.onClose}
              />
              <Button
                caption={this.state.isSaving ? 'Saving...' : 'Save'}
                type='submit'
                buttonStyle='primary'
                isFitContent={true}
                isAllScreens={true}
                isEnabled={!this.state.isSaving}
                onClick={this.handleSave}
              />
            </div>
          </div>
        </form>
      </Modal>
    );
  }
}


GroupEditModal.propTypes = {
  group: object,
  onClose: func.isRequired,
  onSaved: func.isRequired
};
