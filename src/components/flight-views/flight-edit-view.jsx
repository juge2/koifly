import React from 'react';
import { object, shape, string } from 'prop-types';
import AltitudeInput from '../common/inputs/altitude-input';
import Button from '../common/buttons/button';
import dataService from '../../services/data-service';
import DateInput from '../common/inputs/date-input';
import Description from '../common/section/description';
import DesktopBottomGrid from '../common/grids/desktop-bottom-grid';
import DomUtil from '../../utils/dom-util';
import DropdownInput from '../common/inputs/dropdown-input';
import ErrorBox from '../common/notice/error-box';
import errorTypes from '../../errors/error-types';
import FlightDraftService from '../../services/flight-draft-service';
import FlightModel from '../../models/flight';
import FlightNotesEditor from './flight-notes-editor';
import FlightStagedMediaEditor from './flight-staged-media-editor';
import FightTrackUpload from './flight-track-upload';
import GliderModel from '../../models/glider';
import GroupModel from '../../models/group';
import isEqual from 'lodash.isequal';
import Label from '../common/section/label';
import MobileButton from '../common/buttons/mobile-button';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Notice from '../common/notice/notice';
import RemarksInput from '../common/inputs/remarks-input';
import TagsInput from '../common/inputs/tags-input';
import TagService from '../../services/tag-service';
import { normalizeTags } from '../../utils/tags';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionRow from '../common/section/section-row';
import SectionTitle from '../common/section/section-title';
import SiteModel from '../../models/site';
import AirtimeInput from '../common/inputs/airtime-input';
import Util from '../../utils/util';
import Validation from '../../utils/validation';
import ValidationError from '../common/section/validation-error';
import View from '../common/view';
import { validateNotes } from '../../utils/flight-notes';
import mediaService from '../../services/media-service';

require('./flight-edit-view.less');

const VISIBILITY_OPTIONS = [
  { value: 'me', text: 'Me only' },
  { value: 'groups', text: 'Groups' },
  { value: 'public', text: 'Public' }
];


export default class FlightEditView extends React.Component {
  constructor() {
    super();
    this.formFields = {
      date: null,
      time: null,
      siteId: null,
      altitude: null,
      airtime: null,
      gliderId: null,
      remarks: null,
      notes: null,
      tags: null,
      hours: null,
      minutes: null,
      visibility: null,
      groupIds: null
    };

    this.state = {
      isDeleting: false,
      isInputInFocus: false,
      isSaving: false,
      item: null, // no data received
      loadingError: null,
      processingError: null,
      showNewSiteNotice: false,
      takeoffCoords: null,
      validationErrors: Object.assign({}, this.formFields),
      stagedMedia: [],
      mediaSaveStatus: null,
      mediaSavePercent: 0,
      mediaUploadErrors: [],
      isUploadingMedia: false,
      groups: []
    };
    this.newlyCreatedFlightId = null;

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    this.handleGroupToggle = this.handleGroupToggle.bind(this);
    this.handleAllGroupsToggle = this.handleAllGroupsToggle.bind(this);
    this.handleInputFocus = this.handleInputFocus.bind(this);
    this.handleInputBlur = this.handleInputBlur.bind(this);
    this.handleCancelEdit = this.handleCancelEdit.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
    this.handleDeleteItem = this.handleDeleteItem.bind(this);
    this.handleAddNewSite = this.handleAddNewSite.bind(this);
    this.handleFlightTrackData = this.handleFlightTrackData.bind(this);
    this.handleEditIGC = this.handleEditIGC.bind(this);
    this.handleStagedMediaChange = this.handleStagedMediaChange.bind(this);
    this.handleRetryStagedMedia = this.handleRetryStagedMedia.bind(this);
  }

  componentDidMount() {
    GroupModel.loadList()
      .then(response => {
        const groups = (response && response.groups) || [];
        this.setState(prev => {
          const item = prev.item;
          if (!item) {
            return { groups };
          }
          const availableGroupIds = groups.map(group => Number(group.id));
          const currentGroupIds = Array.isArray(item.groupIds)
            ? item.groupIds.map(groupId => Number(groupId))
              .filter(groupId => availableGroupIds.indexOf(groupId) !== -1)
            : [];
          let nextGroupIds = currentGroupIds;
          if (item.visibility === 'groups' && !nextGroupIds.length && availableGroupIds.length) {
            nextGroupIds = availableGroupIds;
          }
          const groupIdsChanged = !Array.isArray(item.groupIds) ||
            item.groupIds.length !== nextGroupIds.length ||
            item.groupIds.some((groupId, index) => Number(groupId) !== nextGroupIds[index]);
          return {
            groups,
            item: groupIdsChanged
              ? Object.assign({}, item, { groupIds: nextGroupIds })
              : item
          };
        }, () => {
          if (this.state.item) {
            this.updateValidationErrors(this.getValidationErrors(true));
          }
        });
      })
      .catch(() => {});
  }

  /**
   * Once store data was modified or on initial rendering,
   * requests for presentational data form the Model
   * and updates component's state
   */
  handleStoreModified() {
    // If waiting for server response
    // ignore any other data updates
    if (this.isProcessing()) {
      return;
    }

    const isNewFlight = !this.props.match.params.id;

    // Keep the current form (including uploaded IGC and unsaved edits) when
    // unrelated store data changes while the flight is being edited. Only
    // merge lazily loaded details (IGC and in-flight notes) once they arrive.
    if (this.state.item !== null) {
      const flightId = this.props.match.params.id;
      if (flightId && (this.state.item.notes === undefined || this.state.item.igc === undefined)) {
        const freshItem = FlightModel.getEditOutput(flightId);
        if (freshItem && !freshItem.error) {
          const updates = {};
          if (this.state.item.notes === undefined && freshItem.notes !== undefined) {
            updates.notes = freshItem.notes;
          }
          if (this.state.item.igc === undefined && freshItem.igc !== undefined) {
            updates.igc = freshItem.igc;
            updates.igcFileName = freshItem.igcFileName;
          }
          if (Object.keys(updates).length) {
            this.setState({ item: Object.assign({}, this.state.item, updates) });
          }
        }
      }
      return;
    }

    // Fetch item
    const item = FlightModel.getEditOutput(this.props.match.params.id);

    // Check for errors
    if (item && item.error) {
      this.setState({ loadingError: item.error });
      return;
    }

    if (isNewFlight && item) {
      const pilotId = dataService.store.pilot && dataService.store.pilot.id;
      const draft = FlightDraftService.get(pilotId);
      if (draft) {
        const siteId = draft.item && draft.item.siteId;
        const hasSelectedSite = siteId !== null && siteId !== undefined &&
          siteId !== '' && siteId !== 0 && siteId !== '0';

        this.setState({
          item: Object.assign({}, item, draft.item),
          takeoffCoords: draft.takeoffCoords || null,
          showNewSiteNotice: Boolean(draft.showNewSiteNotice && !hasSelectedSite),
          stagedMedia: Array.isArray(draft.stagedMedia) ? draft.stagedMedia : [],
          loadingError: null
        });
        return;
      }
    }

    this.setState({
      item: item,
      loadingError: null
    });
  }

  /**
   * Updates state which represents input values
   * @param {string} inputName - key for this.state.item
   * @param {string} inputValue
   */
  handleInputChange(inputName, inputValue) {
    const newItem = Object.assign({}, this.state.item, { [inputName]: inputValue });
    this.setState({ item: newItem }, () => {
      this.updateValidationErrors(this.getValidationErrors(true));
    });
  }

  handleVisibilityChange(inputName, value) {
    FlightModel.rememberVisibility(value);
    const current = this.state.item || {};
    const updates = { visibility: value };
    if (value === 'groups') {
      const selectedIds = Array.isArray(current.groupIds)
        ? current.groupIds
          .map(id => Number(id))
          .filter(id => Number.isInteger(id) && id > 0)
        : [];
      if (!selectedIds.length && this.state.groups.length) {
        updates.groupIds = this.state.groups.map(group => Number(group.id));
        FlightModel.rememberGroupIds(updates.groupIds);
      } else if (!Array.isArray(current.groupIds)) {
        updates.groupIds = selectedIds;
      }
    }
    const newItem = Object.assign({}, current, updates);
    this.setState({ item: newItem }, () => {
      this.updateValidationErrors(this.getValidationErrors(true));
    });
  }

  handleGroupToggle(groupId, event) {
    const numericId = Number(groupId);
    const selectedIds = (this.state.item.groupIds || [])
      .map(id => Number(id))
      .filter(id => Number.isInteger(id));
    const nextGroupIds = event.target.checked
      ? selectedIds.concat([ numericId ]).filter((id, index, list) => list.indexOf(id) === index)
      : selectedIds.filter(id => id !== numericId);
    FlightModel.rememberGroupIds(nextGroupIds);
    const newItem = Object.assign({}, this.state.item, { groupIds: nextGroupIds });
    this.setState({ item: newItem }, () => {
      this.updateValidationErrors(this.getValidationErrors(true));
    });
  }

  handleAllGroupsToggle(event) {
    const nextGroupIds = event.target.checked
      ? this.state.groups.map(group => Number(group.id))
      : [];
    FlightModel.rememberGroupIds(nextGroupIds);
    const newItem = Object.assign({}, this.state.item, { groupIds: nextGroupIds });
    this.setState({ item: newItem }, () => {
      this.updateValidationErrors(this.getValidationErrors(true));
    });
  }

  handleInputFocus() {
    this.setState({ isInputInFocus: true });
  }

  handleInputBlur() {
    this.setState({ isInputInFocus: false });
  }

  handleCancelEdit() {
    if (!this.props.match.params.id) {
      FlightDraftService.clear();
    }

    if (this.props.match.params.id) {
      navigationService.goToItemView(FlightModel.keys.single, this.props.match.params.id);
    } else {
      navigationService.goToListView(FlightModel.keys.plural);
    }
  }

  handleSubmit(event) {
    if (event) {
      event.preventDefault();
    }

    const validationErrors = this.getValidationErrors();
    if (validationErrors) {
      DomUtil.scrollToTheTop();
      this.updateValidationErrors(validationErrors);
      return;
    }

    // If no errors
    const isNewFlight = !this.props.match.params.id;
    const stagedMedia = this.state.stagedMedia.slice();
    this.setState({
      isSaving: true,
      mediaUploadErrors: [],
      mediaSaveStatus: null
    });
    FlightModel
      .saveItem(this.state.item)
      .then(response => {
        const savedId = response && response.savedId ? response.savedId : this.state.item.id;
        if (!stagedMedia.length || !savedId) {
          return { savedId, errors: [] };
        }
        if (isNewFlight) {
          this.newlyCreatedFlightId = savedId;
          this.setState({
            item: Object.assign({}, this.state.item, { id: savedId })
          });
        }
        return this.uploadStagedMedia(savedId, stagedMedia)
          .then(uploadResult => Object.assign({ savedId }, uploadResult));
      })
      .then(result => {
        if (result.errors && result.errors.length) {
          const failedKeys = result.errors.map(entry => entry.key);
          this.setState({
            isSaving: false,
            isUploadingMedia: false,
            mediaSaveStatus: null,
            stagedMedia: stagedMedia.filter(item => failedKeys.indexOf(item.key) !== -1),
            mediaUploadErrors: result.errors
          });
          return;
        }
        this.setState({
          isSaving: false,
          isUploadingMedia: false,
          mediaSaveStatus: null,
          stagedMedia: [],
          mediaUploadErrors: []
        });
        if (isNewFlight && result.savedId) {
          FlightModel.rememberVisibility(this.state.item.visibility || 'me');
          if (this.state.item.visibility === 'groups') {
            FlightModel.rememberGroupIds(this.state.item.groupIds || []);
          }
          FlightDraftService.clear();
          navigationService.goToItemView(FlightModel.keys.single, result.savedId);
        } else {
          this.handleCancelEdit();
        }
      })
      .catch(error => {
        this.setState({ isUploadingMedia: false, mediaSaveStatus: null });
        this.updateProcessingError(error);
      });
  }

  handleStagedMediaChange(stagedMedia) {
    this.setState({ stagedMedia });
  }

  handleRetryStagedMedia() {
    const item = this.state.item;
    const flightId = item && item.id;
    const stagedMedia = this.state.stagedMedia.slice();
    if (!flightId || !stagedMedia.length || this.state.isUploadingMedia) {
      return;
    }
    this.setState({
      isSaving: true,
      isUploadingMedia: true,
      mediaUploadErrors: [],
      mediaSaveStatus: null
    });
    this.uploadStagedMedia(flightId, stagedMedia)
      .then(result => {
        if (result.errors.length) {
          const failedKeys = result.errors.map(entry => entry.key);
          this.setState({
            isSaving: false,
            isUploadingMedia: false,
            mediaSaveStatus: null,
            stagedMedia: stagedMedia.filter(entry => failedKeys.indexOf(entry.key) !== -1),
            mediaUploadErrors: result.errors
          });
          return;
        }
        this.setState({
          isSaving: false,
          isUploadingMedia: false,
          mediaSaveStatus: null,
          stagedMedia: [],
          mediaUploadErrors: []
        });
        const destinationId = this.newlyCreatedFlightId || flightId;
        if (this.newlyCreatedFlightId) {
          navigationService.goToItemView(FlightModel.keys.single, destinationId);
        } else {
          this.handleCancelEdit();
        }
      })
      .catch(error => {
        this.setState({
          isSaving: false,
          isUploadingMedia: false,
          mediaSaveStatus: null
        });
        this.updateProcessingError(error);
      });
  }

  handleDeleteItem() {
    const alertMessage = 'Delete this flight?';

    if (window.confirm(alertMessage)) {
      this.setState({ isDeleting: true });
      FlightModel
        .deleteItem(this.props.match.params.id)
        .then(() => navigationService.goToListView(FlightModel.keys.plural))
        .catch(error => this.updateProcessingError(error));
    }
  }

  handleAddNewSite() {
    const pilotId = dataService.store.pilot && dataService.store.pilot.id;
    FlightDraftService.save({
      pilotId,
      item: this.state.item,
      takeoffCoords: this.state.takeoffCoords,
      showNewSiteNotice: this.state.showNewSiteNotice,
      stagedMedia: this.state.stagedMedia
    });

    this.props.history.push({
      pathname: `/${encodeURIComponent(SiteModel.keys.single)}/0/edit`,
      state: { takeoffCoords: this.state.takeoffCoords }
    });
  }

  handleEditIGC() {
    if (this.props.match.params.id) {
      navigationService.goToFlightIgcEditView(this.props.match.params.id);
    }
  }

  handleFlightTrackData(flightTrackData, igc, igcFileName) {
    if (flightTrackData === undefined && igc === undefined && igcFileName === undefined) {
      const newItem = Object.assign({}, this.state.item, {
        igc: null,
        igcFileName: null
      });
      this.setState({ item: newItem });
      return;
    }

    if (!flightTrackData || typeof flightTrackData !== 'object' || !igc ||
      !Array.isArray(flightTrackData.flightPoints) || !flightTrackData.flightPoints.length
    ) {
      return;
    }

    if (!flightTrackData.siteId) {
      this.setState({
        showNewSiteNotice: true,
        takeoffCoords: flightTrackData.flightPoints[0].lat + ' ' + flightTrackData.flightPoints[0].lng
      });
      this.handleInputChange('siteId', 0);
    }

    const { altitude, date, time, hours, minutes, siteId } = this.state.item;
    const flightTrackHoursMinutes = Util.getHoursMinutes(flightTrackData.airtime);
    const tags = normalizeTags(this.state.item.tags);
    const nextTags = flightTrackData.isSledRide
      ? normalizeTags(tags.concat('sled ride'))
      : tags;

    const newItem = Object.assign({}, this.state.item, {
      date: flightTrackData.date || date,
      time: (flightTrackData.tz && flightTrackData.time) ? flightTrackData.time : time,
      tz: flightTrackData.tz,
      siteId: flightTrackData.siteId || siteId,
      altitude: flightTrackData.maxAltitude || altitude,
      maxAltitude: flightTrackData.maxAltitude,
      minAltitude: flightTrackData.minAltitude,
      hours: flightTrackData.airtime ? flightTrackHoursMinutes.hours : hours,
      minutes: flightTrackData.airtime ? flightTrackHoursMinutes.minutes : minutes,
      tags: nextTags,
      igc,
      igcFileName
    });

    this.setState({ item: newItem }, () => {
      this.updateValidationErrors(this.getValidationErrors(true));
    });
  }

  uploadStagedMedia(flightId, items) {
    const errors = [];
    const uploadedKeys = [];
    this.setState({ isUploadingMedia: true });

    const uploadNext = index => {
      if (index >= items.length) {
        return Promise.resolve({ errors, uploadedKeys });
      }
      const item = items[index];
      const label = item.kind === 'file'
        ? (item.file && item.file.name) || 'file'
        : (item.data && (item.data.title || item.data.externalUrl)) || 'external link';
      this.setState({
        mediaSaveStatus: `Saving media ${index + 1}/${items.length}: ${label}`,
        mediaSavePercent: 0
      });

      if (item.kind === 'external') {
        return mediaService
          .addExternalMedia(flightId, item.data)
          .then(() => {
            uploadedKeys.push(item.key);
            return uploadNext(index + 1);
          })
          .catch(error => {
            errors.push({ key: item.key, label, error });
            return uploadNext(index + 1);
          });
      }

      const attemptUpload = attempt => mediaService
        .uploadFile(flightId, item.file, {
          onProgress: progress => {
            if (this.state.isSaving && this.state.isUploadingMedia) {
              this.setState({ mediaSavePercent: progress.percent });
            }
          }
        })
        .catch(error => {
          if (error && error.retryable && attempt < 2) {
            this.setState({
              mediaSaveStatus: `Connection issue, retrying (${attempt + 1}/2): ${label}`,
              mediaSavePercent: 0
            });
            return new Promise(resolve => {
              setTimeout(resolve, 1000 * (attempt + 1));
            }).then(() => attemptUpload(attempt + 1));
          }
          throw error;
        });

      return attemptUpload(0)
        .then(() => {
          uploadedKeys.push(item.key);
          return uploadNext(index + 1);
        })
        .catch(error => {
          errors.push({ key: item.key, label, error });
          return uploadNext(index + 1);
        });
    };

    return uploadNext(0);
  }

  getValidationErrors(isSoft) {
    const validationErrors = Validation.getValidationErrors(
      FlightModel.getValidationConfig(),
      this.state.item,
      isSoft
    ) || {};

    if (this.state.item && this.state.item.notes !== undefined) {
      const notesError = validateNotes(this.state.item.notes);
      if (notesError) {
        validationErrors.notes = notesError;
      }
    }

    if (this.state.item && this.state.item.visibility === 'groups' &&
      (!Array.isArray(this.state.item.groupIds) || !this.state.item.groupIds.length)
    ) {
      validationErrors.groupIds = 'Select at least one group';
    }

    return Object.keys(validationErrors).length ? validationErrors : null;
  }

  /**
   * Updates state with received error
   * marks that view finished processing saving/deleting operation
   * @param {object} error
   *   @param {string} error.type
   *   @param {string} error.message
   *   @param {string} [error.errors]
   */
  updateProcessingError(error) {
    if (error.type === errorTypes.VALIDATION_ERROR &&
      error.errors && Object.keys(error.errors).length
    ) {
      this.updateValidationErrors(error.errors);
      error = null;
    }

    this.setState({
      processingError: error,
      isSaving: false,
      isDeleting: false
    });
  }

  /**
   * If validation errors changed, updates validation errors state
   * @param {object} validationErrors - object where key is a form field name, value is error message
   */
  updateValidationErrors(validationErrors) {
    validationErrors = Object.assign({}, this.formFields, validationErrors);

    if (!isEqual(validationErrors, this.state.validationErrors)) {
      this.setState({ validationErrors: validationErrors });
    }
  }

  /**
   * Whether view is processing saving or deleting operation
   * @returns {boolean} - true if processing, false - if not
   */
  isProcessing() {
    return this.state.isSaving || this.state.isDeleting;
  }

  renderNavigationMenu() {
    return (
      <NavigationMenu
        currentView={FlightModel.getModelKey()}
        isPositionFixed={!this.state.isInputInFocus}
      />
    );
  }

  renderSimpleLayout(children) {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu
          leftButtonCaption='Cancel'
          onLeftClick={this.handleCancelEdit}
        />
        {this.renderNavigationMenu()}
        {children}
      </View>
    );
  }

  renderLoader() {
    return this.renderSimpleLayout(
      <SectionLoader/>
    );
  }

  renderLoadingError() {
    return this.renderSimpleLayout(
      <ErrorBox error={this.state.loadingError} onTryAgain={this.handleStoreModified}/>
    );
  }

  renderProcessingError() {
    if (this.state.processingError) {
      return <ErrorBox error={this.state.processingError} isPadded={true}/>;
    }
  }

  renderMobileButtons() {
    return (
      <div>
        <MobileButton
          caption={this.state.isSaving ? 'Saving...' : 'Save'}
          type='submit'
          buttonStyle='primary'
          onClick={this.handleSubmit}
          isEnabled={!this.isProcessing()}
        />
        {this.renderMobileDeleteButton()}
      </div>
    );
  }

  renderMobileDeleteButton() {
    if (this.props.match.params.id) {
      return (
        <MobileButton
          caption={this.state.isDeleting ? 'Deleting...' : 'Delete'}
          buttonStyle='warning'
          onClick={this.handleDeleteItem}
          isEnabled={!this.isProcessing()}
        />
      );
    }
  }

  renderDesktopButtons() {
    return (
      <DesktopBottomGrid
        leftElements={[
          this.renderSaveButton(),
          this.renderCancelButton()
        ]}
        rightElement={this.renderDeleteButton()}
      />
    );
  }

  renderSaveButton() {
    return (
      <Button
        caption={this.state.isSaving ? 'Saving...' : 'Save'}
        type='submit'
        buttonStyle='primary'
        onClick={this.handleSubmit}
        isEnabled={!this.isProcessing()}
      />
    );
  }

  renderCancelButton() {
    return (
      <Button
        caption='Cancel'
        buttonStyle='secondary'
        onClick={this.handleCancelEdit}
        isEnabled={!this.isProcessing()}
      />
    );
  }

  renderDeleteButton() {
    if (this.props.match.params.id) {
      return (
        <Button
          caption={this.state.isDeleting ? 'Deleting...' : 'Delete'}
          buttonStyle='warning'
          onClick={this.handleDeleteItem}
          isEnabled={!this.isProcessing()}
        />
      );
    }
  }

  renderMobileTopMenu() {
    return (
      <MobileTopMenu
        leftButtonCaption='Cancel'
        rightButtonCaption='Save'
        onLeftClick={this.handleCancelEdit}
        onRightClick={this.handleSubmit}
        isPositionFixed={!this.state.isInputInFocus}
      />
    );
  }

  renderNewSiteNotice() {
    if (this.state.showNewSiteNotice && this.state.takeoffCoords) {
      const coords = Util.stringToCoordinates(this.state.takeoffCoords);
      return (
        <Notice
          isPadded={true}
          isScrollToTopEnabled={false}
          text={'No site near takeoff coordinates (' + coords.lat.toFixed(6) + ', ' + coords.lng.toFixed(6) + ') found. Create new site?'}
          buttonText={'Create new'}
          onClick={this.handleAddNewSite}
          onClose={() => this.setState({ showNewSiteNotice: false })}
        />
      );
    }
  }

  renderVisibilityControls() {
    const visibility = this.state.item.visibility || 'me';
    const selectedGroupIds = (this.state.item.groupIds || []).map(id => Number(id));
    const allGroupIds = (this.state.groups || []).map(group => Number(group.id));
    const allGroupsSelected = allGroupIds.length > 0 &&
      allGroupIds.every(groupId => selectedGroupIds.indexOf(groupId) !== -1);

    return (
      <SectionRow>
        {!!this.state.validationErrors.groupIds && (
          <ValidationError message={this.state.validationErrors.groupIds}/>
        )}
        <div className='flight-visibility-row'>
          <Label>Visibility:</Label>
          <div className='flight-visibility-controls'>
            <div className='flight-visibility-switch' role='radiogroup' aria-label='Visibility'>
              {VISIBILITY_OPTIONS.map(option => (
                <label
                  key={option.value}
                  className={
                    'flight-visibility-switch-option' +
                    (visibility === option.value ? ' x-active' : '')
                  }
                >
                  <input
                    type='radio'
                    name='flight-visibility'
                    value={option.value}
                    checked={visibility === option.value}
                    onChange={() => this.handleVisibilityChange('visibility', option.value)}
                    onFocus={this.handleInputFocus}
                    onBlur={this.handleInputBlur}
                  />
                  <span>{option.text}</span>
                </label>
              ))}
            </div>

            {visibility === 'groups' && (
              <div className='flight-visibility-groups flight-visibility-groups-inline'>
                {this.state.groups.length === 0 ? (
                  <span className='flight-visibility-empty'>
                    No groups yet — manage groups in Pilot.
                  </span>
                ) : (
                  <React.Fragment>
                    <label className='flight-visibility-group-option flight-visibility-group-select-all'>
                      <input
                        type='checkbox'
                        checked={allGroupsSelected}
                        onChange={this.handleAllGroupsToggle}
                        onFocus={this.handleInputFocus}
                        onBlur={this.handleInputBlur}
                      />
                      <span>Select all</span>
                    </label>
                    {this.state.groups.map(group => (
                      <label
                        key={group.id}
                        className='flight-visibility-group-option'
                      >
                        <input
                          type='checkbox'
                          checked={selectedGroupIds.indexOf(Number(group.id)) !== -1}
                          onChange={event => this.handleGroupToggle(group.id, event)}
                          onFocus={this.handleInputFocus}
                          onBlur={this.handleInputBlur}
                        />
                        <span>{group.name}</span>
                      </label>
                    ))}
                  </React.Fragment>
                )}
              </div>
            )}
          </div>
        </div>
        {visibility === 'public' && (
          <Description>
            Anyone with the flight URL will be able to view this flight without logging in.
          </Description>
        )}
      </SectionRow>
    );
  }

  render() {
    if (this.state.loadingError) {
      return this.renderLoadingError();
    }

    if (this.state.item === null) {
      return this.renderLoader();
    }

    const sites = SiteModel.getSiteValueTextList();
    const gliders = GliderModel.getGliderValueTextList();

    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        {this.renderMobileTopMenu()}

        <form>
          {this.renderProcessingError()}

          {this.state.mediaSaveStatus && (
            <div className='flight-media-saving-notice' data-testid='flight-media-saving'>
              {this.state.mediaSaveStatus}
              {this.state.mediaSavePercent ? ` (${this.state.mediaSavePercent}%)` : ''}
            </div>
          )}

          {this.state.mediaUploadErrors.length > 0 && (
            <div className='flight-media-upload-errors' role='alert'>
              Flight is saved, but some media could not be uploaded:
              <ul>
                {this.state.mediaUploadErrors.map(entry => (
                  <li key={entry.key}>
                    {entry.label}: {entry.error && entry.error.message
                      ? entry.error.message
                      : 'Upload failed.'}
                  </li>
                ))}
              </ul>
              <Button
                caption={this.state.isUploadingMedia ? 'Retrying...' : 'Retry failed media'}
                buttonStyle='primary'
                isFitContent={true}
                isAllScreens={true}
                isEnabled={!this.state.isUploadingMedia}
                onClick={this.handleRetryStagedMedia}
              />
            </div>
          )}

          <Section>
            <SectionTitle>
              Edit Flight
            </SectionTitle>

            <SectionTitle isSubtitle={true}>
              Upload IGC:
            </SectionTitle>

            <SectionRow isMobileLast={true}>
              <FightTrackUpload
                igc={this.state.item.igc}
                onLoad={this.handleFlightTrackData}
                editIgcButton={this.props.match.params.id && this.state.item.igc ? (
                  <Button
                    caption='Edit IGC'
                    onClick={this.handleEditIGC}
                    isFitContent={true}
                  />
                ) : null}
              />
            </SectionRow>

            <SectionRow>
              <DateInput
                inputDateValue={this.state.item.date}
                inputTimeValue={this.state.item.time}
                labelText='Date*:'
                errorMessage={
                  this.state.validationErrors.date ||
                  this.state.validationErrors.time
                }
                onChange={this.handleInputChange}
                onFocus={this.handleInputFocus}
                onBlur={this.handleInputBlur}
              />
            </SectionRow>

            <SectionRow>
              <DropdownInput
                selectedValue={this.state.item.siteId || '0'}
                options={sites}
                labelText='Site:'
                inputName='siteId'
                emptyValue={'0'}
                errorMessage={this.state.validationErrors.siteId}
                onChangeFunc={(inputName, inputValue) => {
                  this.handleInputChange(inputName, inputValue === '0' ? null : inputValue);
                }}
                onFocus={this.handleInputFocus}
                onBlur={this.handleInputBlur}
              />
              {this.renderNewSiteNotice()}
            </SectionRow>

            <SectionRow>
              <AltitudeInput
                inputValue={this.state.item.altitude}
                selectedAltitudeUnit={this.state.item.altitudeUnit}
                labelText='Max altitude:'
                errorMessage={this.state.validationErrors.altitude}
                onChange={this.handleInputChange}
                onFocus={this.handleInputFocus}
                onBlur={this.handleInputBlur}
              />
            </SectionRow>

            <SectionRow>
              <AirtimeInput
                hours={this.state.item.hours}
                minutes={this.state.item.minutes}
                labelText='Airtime:'
                errorMessage={
                  this.state.validationErrors.airtime ||
                  this.state.validationErrors.hours ||
                  this.state.validationErrors.minutes
                }
                onChange={this.handleInputChange}
                onFocus={this.handleInputFocus}
                onBlur={this.handleInputBlur}
              />
            </SectionRow>

            <SectionRow>
              <DropdownInput
                selectedValue={this.state.item.gliderId || '0'}
                options={gliders}
                labelText='Glider:'
                inputName='gliderId'
                emptyValue={'0'}
                noSort={true}
                errorMessage={this.state.validationErrors.gliderId}
                onChangeFunc={(inputName, inputValue) => {
                  this.handleInputChange(inputName, inputValue === '0' ? null : inputValue);
                }}
                onFocus={this.handleInputFocus}
                onBlur={this.handleInputBlur}
              />
            </SectionRow>

            {this.renderVisibilityControls()}

            <SectionRow>
              <TagsInput
                tags={this.state.item.tags}
                suggestions={TagService.getSuggestions(FlightModel.keys.plural, [ 'sled ride' ])}
                labelText='Tags:'
                inputName='tags'
                errorMessage={this.state.validationErrors.tags}
                onChange={this.handleInputChange}
                onFocus={this.handleInputFocus}
                onBlur={this.handleInputBlur}
              />
            </SectionRow>

            <SectionRow>
              <RemarksInput
                inputValue={this.state.item.remarks}
                labelText='Remarks:'
                isMarkdown={true}
                errorMessage={this.state.validationErrors.remarks}
                onChange={this.handleInputChange}
                onFocus={this.handleInputFocus}
                onBlur={this.handleInputBlur}
              />
            </SectionRow>

            <SectionRow isMobileLast={true}>
              {this.state.item.notes === undefined ? (
                <div className='flight-notes-editor-loading'>Loading in-flight notes...</div>
              ) : (
                <FlightNotesEditor
                  notes={this.state.item.notes}
                  igc={this.state.item.igc}
                  flightTime={this.state.item.time}
                  terrainProfile={this.state.item.terrainProfile}
                  errorMessage={this.state.validationErrors.notes}
                  onChange={this.handleInputChange}
                  onFocus={this.handleInputFocus}
                  onBlur={this.handleInputBlur}
                />
              )}
            </SectionRow>

            {!this.props.match.params.id && (
              <SectionRow>
                <FlightStagedMediaEditor
                  stagedMedia={this.state.stagedMedia}
                  onChange={this.handleStagedMediaChange}
                />
              </SectionRow>
            )}

            {this.renderDesktopButtons()}

          </Section>

          {this.renderMobileButtons()}

        </form>

        {this.renderNavigationMenu()}
      </View>
    );
  }
}


FlightEditView.propTypes = {
  match: shape({
    params: shape({
      id: string // url args
    })
  }).isRequired,
  history: object
};
