import React from 'react';
import { Link } from 'react-router-dom';
import { shape, string } from 'prop-types';
import BreadCrumbs from '../common/bread-crumbs';
import Button from '../common/buttons/button';
import DesktopBottomGrid from '../common/grids/desktop-bottom-grid';
import DomUtil from '../../utils/dom-util';
import ErrorBox from '../common/notice/error-box';
import errorTypes from '../../errors/error-types';
import FlightIgcRecordsTable from './flight-igc-records-table';
import FlightModel from '../../models/flight';
import FightMapAndCharts from './flight-map-and-charts';
import igcService from '../../services/igc-service';
import KoiflyError from '../../errors/error';
import MobileButton from '../common/buttons/mobile-button';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionRow from '../common/section/section-row';
import SectionTitle from '../common/section/section-title';
import Util from '../../utils/util';
import View from '../common/view';

require('./flight-igc-edit-view.less');


const ALTITUDE_GLITCH_THRESHOLD = 100;


export default class FlightIgcEditView extends React.Component {
  constructor() {
    super();
    this.state = this.getInitialState();

    this.originalIgc = null;
    this.gpsAltIndexes = null;
    this.history = [];
    this.pointEditorRef = null;

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleBack = this.handleBack.bind(this);
    this.handleSave = this.handleSave.bind(this);
    this.handleSelectPoint = this.handleSelectPoint.bind(this);
    this.handleRemovePoint = this.handleRemovePoint.bind(this);
    this.handleApplyPoint = this.handleApplyPoint.bind(this);
    this.handleUndo = this.handleUndo.bind(this);
    this.handleToggleFilter = this.handleToggleFilter.bind(this);
    this.handleChartHover = this.handleChartHover.bind(this);
    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleRawChange = this.handleRawChange.bind(this);
    this.handleInputFocus = this.handleInputFocus.bind(this);
    this.handleInputBlur = this.handleInputBlur.bind(this);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.match.params.id !== this.props.match.params.id) {
      this.originalIgc = null;
      this.gpsAltIndexes = null;
      this.history = [];
      this.setState(this.getInitialState(), () => this.handleStoreModified());
    }
  }

  handleStoreModified() {
    if (this.state.isSaving) {
      return;
    }

    const flightId = this.getFlightId();
    const item = FlightModel.getEditOutput(flightId);

    if (item && item.error) {
      this.setState({ loadingError: item.error });
      return;
    }

    if (!item) {
      this.setState({ item: null });
      return;
    }

    if (item.igc === undefined) {
      const storeItem = FlightModel.getStoreContent(flightId);
      if (storeItem && storeItem._igcLoadFailed) {
        this.setState({
          item,
          loadingError: new KoiflyError(errorTypes.DB_READ_ERROR, 'Couldn\'t load the IGC file.')
        });
        return;
      }

      this.setState({ item, loadingError: null });
      return;
    }

    if (!this.originalIgc && item.igc) {
      this.initializeIgc(item);
      return;
    }

    this.setState({ item, loadingError: null });
  }

  handleBack() {
    const hasChanges = this.history.length > 0 || this.isPointDirty();
    if (hasChanges && !window.confirm('Discard all IGC changes?')) {
      return;
    }

    navigationService.goToItemView(FlightModel.keys.single, this.getFlightId());
  }

  handleSave() {
    if (this.state.isSaving) {
      return;
    }
    this.applyPointEdit(() => this.saveIgc());
  }

  handleSelectPoint(index) {
    if (index === this.state.selectedIndex) {
      this.scrollToPointEditor();
      return;
    }

    if (this.isPointDirty()) {
      this.applyPointEdit(() => this.selectPoint(index));
    } else {
      this.selectPoint(index);
    }
  }

  handleRemovePoint(index) {
    if (this.isPointDirty() && index !== this.state.selectedIndex) {
      this.applyPointEdit(() => this.removePointAt(index));
      return;
    }

    this.removePointAt(index);
  }

  handleApplyPoint() {
    this.applyPointEdit();
  }

  handleUndo() {
    if (!this.history.length) {
      return;
    }

    const previousIgc = this.history.pop();
    this.updateIgcText(previousIgc, this.state.selectedIndex);
  }

  handleToggleFilter() {
    this.setState({ showOnlySuspicious: !this.state.showOnlySuspicious });
  }

  handleChartHover(index) {
    this.setState({ hoveredIndex: index });
  }

  handleInputChange(event) {
    this.handleEditValueChange(event.target.name, event.target.value);
  }

  handleEditValueChange(field, value) {
    const record = this.getSelectedRecord();
    if (!record || !this.state.editValues) {
      return;
    }

    const editValues = Object.assign({}, this.state.editValues, { [field]: value });
    let pointError = null;
    try {
      editValues.raw = this.getRawFromValues(editValues, record, 'decoded');
    } catch (error) {
      pointError = error.message;
    }

    this.setState({ editValues, pointError, rawSource: 'decoded' });
  }

  handleRawChange(event) {
    const value = event.target.value;
    const editValues = Object.assign({}, this.state.editValues, { raw: value });
    let pointError = null;

    try {
      const decoded = igcService.decodeBRecord(value, this.gpsAltIndexes);
      Object.assign(editValues, this.getEditValuesFromDecoded(decoded, value));
    } catch (error) {
      pointError = error.message;
    }

    this.setState({ editValues, pointError, rawSource: 'raw' });
  }

  handleInputFocus() {
    this.setState({ isInputInFocus: true });
  }

  handleInputBlur() {
    this.setState({ isInputInFocus: false });
  }

  initializeIgc(item) {
    try {
      const { records, gpsAltIndexes } = igcService.getBRecordsDetails(item.igc);
      if (!records.length) {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'No flight records found in the IGC file.');
      }

      this.originalIgc = item.igc;
      this.gpsAltIndexes = gpsAltIndexes;
      this.history = [];

      const rows = this.getRows(records);
      const glitches = rows.filter(row => row.isGlitch);
      const selectedIndex = glitches.length ? glitches[0].index : 0;

      this.setState({
        canUndo: false,
        chartRevision: this.state.chartRevision + 1,
        editValues: this.getEditValues(records[selectedIndex]),
        hoveredIndex: null,
        igcText: item.igc,
        item,
        loadingError: null,
        pointError: null,
        rawSource: 'decoded',
        records,
        selectedIndex,
        showOnlySuspicious: glitches.length > 0
      });
    } catch (error) {
      const loadingError = error instanceof KoiflyError
        ? error
        : new KoiflyError(errorTypes.VALIDATION_ERROR, 'Couldn\'t parse the IGC file.');
      this.setState({ item, loadingError });
    }
  }

  getRows(records = this.state.records) {
    return records.map((record, index) => {
      const previous = records[index - 1];
      const next = records[index + 1];
      const previousAltitudeDiff = previous ? record.altitude - previous.altitude : null;
      const nextAltitudeDiff = next ? next.altitude - record.altitude : null;
      const isGlitch = previousAltitudeDiff !== null &&
        nextAltitudeDiff !== null &&
        Math.abs(previousAltitudeDiff) > ALTITUDE_GLITCH_THRESHOLD &&
        Math.abs(nextAltitudeDiff) > ALTITUDE_GLITCH_THRESHOLD &&
        previousAltitudeDiff * nextAltitudeDiff < 0;

      return Object.assign({}, record, {
        isGlitch,
        nextAltitudeDiff,
        previousAltitudeDiff
      });
    });
  }

  getSelectedRecord() {
    return this.state.records[this.state.selectedIndex] || null;
  }

  getEditValues(record) {
    const time = igcService.formatTimeOfDay(record.timeInSeconds);
    return {
      gpsAltitude: record.gpsAltitude === null ? '' : record.gpsAltitude.toString(),
      lat: record.lat.toFixed(6),
      lng: record.lng.toFixed(6),
      pressureAltitude: record.pressureAltitude.toString(),
      raw: record.raw,
      time: `${time.substr(0, 2)}:${time.substr(2, 2)}:${time.substr(4, 2)}`
    };
  }

  getEditValuesFromDecoded(decoded, raw) {
    return this.getEditValues(Object.assign({}, decoded, { raw }));
  }

  getRawFromValues(values, record, rawSource) {
    if (rawSource === 'raw') {
      igcService.decodeBRecord(values.raw, this.gpsAltIndexes);
      return values.raw;
    }

    const changes = {
      lat: this.parseCoordinateValue(values.lat, true),
      lng: this.parseCoordinateValue(values.lng, false),
      pressureAltitude: this.parseAltitudeValue(values.pressureAltitude, 'Pressure altitude'),
      timeInSeconds: this.parseTimeValue(values.time)
    };

    if (this.gpsAltIndexes && values.gpsAltitude.trim() !== '') {
      changes.gpsAltitude = this.parseAltitudeValue(values.gpsAltitude, 'GPS altitude');
    }

    return igcService.encodeBRecord(record.raw, changes, this.gpsAltIndexes);
  }

  getPendingRaw() {
    const record = this.getSelectedRecord();
    if (!record || !this.state.editValues) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Select a flight record first.');
    }
    return this.getRawFromValues(this.state.editValues, record, this.state.rawSource);
  }

  parseTimeValue(value) {
    const match = value.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
    if (!match) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Time should be in HH:MM:SS format.');
    }

    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    if (hours > 23 || minutes > 59 || seconds > 59) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Time should be a valid time of day.');
    }

    return hours * 3600 + minutes * 60 + seconds;
  }

  parseCoordinateValue(value, isLatitude) {
    const limit = isLatitude ? 90 : 180;
    const label = isLatitude ? 'Latitude' : 'Longitude';
    if (value.trim() === '') {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${label} should be a number.`);
    }

    const coordinate = Number(value);
    if (!Number.isFinite(coordinate) || Math.abs(coordinate) > limit) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        `${label} should be between -${limit} and ${limit}.`
      );
    }

    return coordinate;
  }

  parseAltitudeValue(value, label) {
    if (value.trim() === '') {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${label} should be a number.`);
    }

    const altitude = Number(value);
    if (!Number.isFinite(altitude)) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, `${label} should be a number.`);
    }
    return altitude;
  }

  isPointDirty() {
    const record = this.getSelectedRecord();
    if (!record || !this.state.editValues) {
      return false;
    }

    try {
      return this.getPendingRaw() !== record.raw;
    } catch (error) {
      return true;
    }
  }

  updateIgcText(igcText, selectedIndex, callback) {
    try {
      const { records, gpsAltIndexes } = igcService.getBRecordsDetails(igcText);
      if (!records.length) {
        throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'An IGC file must contain at least one flight record.');
      }

      this.gpsAltIndexes = gpsAltIndexes;
      let nextIndex = selectedIndex;
      if (nextIndex === null || nextIndex === undefined) {
        nextIndex = 0;
      }
      nextIndex = Math.min(nextIndex, records.length - 1);
      const hasGlitches = this.getRows(records).some(row => row.isGlitch);

      this.setState({
        canUndo: this.history.length > 0,
        chartRevision: this.state.chartRevision + 1,
        editValues: this.getEditValues(records[nextIndex]),
        hoveredIndex: null,
        igcText,
        pointError: null,
        rawSource: 'decoded',
        records,
        selectedIndex: nextIndex,
        showOnlySuspicious: this.state.showOnlySuspicious && hasGlitches
      }, callback);
    } catch (error) {
      this.setState({ pointError: error.message });
    }
  }

  applyPointEdit(callback) {
    const record = this.getSelectedRecord();
    if (!record || !this.state.editValues) {
      if (callback) {
        callback();
      }
      return true;
    }

    if (!this.isPointDirty()) {
      if (callback) {
        callback();
      }
      return true;
    }

    let raw;
    try {
      raw = this.getRawFromValues(this.state.editValues, record, this.state.rawSource);
    } catch (error) {
      this.setState({ pointError: error.message });
      return false;
    }

    const lines = this.state.igcText.split('\n');
    lines[record.lineIndex] = raw + record.lineSuffix;
    const igcText = lines.join('\n');

    this.history.push(this.state.igcText);
    this.updateIgcText(igcText, this.state.selectedIndex, callback);
    return true;
  }

  removePointAt(index) {
    const { igcText, records, selectedIndex } = this.state;
    const record = records[index];
    if (!record) {
      return;
    }

    if (records.length <= 1) {
      this.setState({ pointError: 'An IGC file must contain at least one flight record.' });
      return;
    }

    const lines = igcText.split('\n');
    lines.splice(record.lineIndex, 1);

    let nextSelectedIndex = selectedIndex;
    if (index === selectedIndex) {
      nextSelectedIndex = Math.min(selectedIndex, records.length - 2);
    } else if (index < selectedIndex) {
      nextSelectedIndex = selectedIndex - 1;
    }

    this.history.push(igcText);
    this.updateIgcText(lines.join('\n'), nextSelectedIndex);
  }

  selectPoint(index) {
    const record = this.state.records[index];
    if (!record) {
      return;
    }

    this.setState({
      editValues: this.getEditValues(record),
      hoveredIndex: null,
      pointError: null,
      rawSource: 'decoded',
      selectedIndex: index
    }, () => this.scrollToPointEditor());
  }

  scrollToPointEditor() {
    if (this.pointEditorRef && this.pointEditorRef.scrollIntoView) {
      this.pointEditorRef.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  saveIgc() {
    const igcText = this.state.igcText;
    this.setState({ isSaving: true, pointError: null, processingError: null });

    igcService
      .parseIgc(igcText)
      .then(parsedIgc => {
        const item = this.state.item;
        const hoursMinutes = Util.getHoursMinutes(parsedIgc.airtime);
        const newItem = Object.assign({}, item, {
          altitude: (parsedIgc.maxAltitude !== null && parsedIgc.maxAltitude !== undefined)
            ? parsedIgc.maxAltitude
            : item.altitude,
          date: parsedIgc.date || item.date,
          hours: hoursMinutes.hours,
          igc: igcText,
          igcFileName: item.igcFileName,
          maxAltitude: parsedIgc.maxAltitude,
          minAltitude: parsedIgc.minAltitude,
          minutes: hoursMinutes.minutes,
          siteId: parsedIgc.siteId || item.siteId,
          time: (parsedIgc.tz && parsedIgc.time) ? parsedIgc.time : item.time
        });

        return FlightModel.saveItem(newItem);
      })
      .then(() => {
        navigationService.goToItemView(FlightModel.keys.single, this.getFlightId());
      })
      .catch(error => {
        this.setState({ isSaving: false, processingError: error });
        DomUtil.scrollToTheTop();
      });
  }

  getFlightId() {
    return this.props.match.params.id;
  }

  getInitialState() {
    return {
      canUndo: false,
      chartRevision: 0,
      editValues: null,
      hoveredIndex: null,
      igcText: null,
      isInputInFocus: false,
      isSaving: false,
      item: null,
      loadingError: null,
      pointError: null,
      processingError: null,
      rawSource: 'decoded',
      records: [],
      selectedIndex: null,
      showOnlySuspicious: false
    };
  }

  renderNavigationMenu() {
    return <NavigationMenu currentView={FlightModel.getModelKey()}/>;
  }

  renderSimpleLayout(children) {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu
          leftButtonCaption='Back'
          onLeftClick={this.handleBack}
        />
        {this.renderNavigationMenu()}
        {children}
      </View>
    );
  }

  renderLoader() {
    return this.renderSimpleLayout(<SectionLoader/>);
  }

  renderError() {
    return this.renderSimpleLayout(
      <ErrorBox error={this.state.loadingError} onTryAgain={this.handleStoreModified}/>
    );
  }

  renderNoIgc() {
    const flightId = this.getFlightId();
    return this.renderSimpleLayout(
      <Section>
        <BreadCrumbs
          elements={[
            <Link to='/flights'>Flights</Link>,
            <Link to={`/flight/${flightId}`}>Flight</Link>,
            'Edit IGC'
          ]}
        />
        <SectionTitle>
          Edit IGC Track
        </SectionTitle>
        <SectionRow>
          <div className='igc-edit-empty'>
            This flight has no IGC file to edit.
          </div>
        </SectionRow>
        <DesktopBottomGrid
          leftElements={[
            <Button caption='Back' onClick={this.handleBack}/>
          ]}
        />
      </Section>
    );
  }

  renderProcessingError() {
    if (this.state.processingError) {
      return <ErrorBox error={this.state.processingError} isPadded={true}/>;
    }
  }

  renderMobileTopMenu() {
    return (
      <MobileTopMenu
        leftButtonCaption='Back'
        rightButtonCaption={this.state.isSaving ? 'Saving...' : 'Save'}
        onLeftClick={this.handleBack}
        onRightClick={this.handleSave}
        isPositionFixed={!this.state.isInputInFocus}
      />
    );
  }

  renderMobileButtons() {
    return (
      <div>
        <MobileButton
          caption={this.state.isSaving ? 'Saving...' : 'Save'}
          buttonStyle='primary'
          onClick={this.handleSave}
          isEnabled={!this.state.isSaving}
        />
      </div>
    );
  }

  renderDesktopButtons() {
    return (
      <DesktopBottomGrid
        leftElements={[
          <Button
            caption={this.state.isSaving ? 'Saving...' : 'Save'}
            buttonStyle='primary'
            onClick={this.handleSave}
            isEnabled={!this.state.isSaving}
          />,
          <Button
            caption='Back'
            buttonStyle='secondary'
            onClick={this.handleBack}
            isEnabled={!this.state.isSaving}
          />
        ]}
      />
    );
  }

  renderToolbar(rows) {
    const glitchCount = rows.filter(row => row.isGlitch).length;
    return (
      <div className='igc-edit-toolbar'>
        <Button
          caption={this.state.showOnlySuspicious
            ? 'Show all points'
            : `Show glitches (${glitchCount})`}
          onClick={this.handleToggleFilter}
          isEnabled={!this.state.showOnlySuspicious ? glitchCount > 0 : true}
          isFitContent={true}
        />
        <Button
          caption='Undo'
          onClick={this.handleUndo}
          isEnabled={this.state.canUndo && !this.state.isSaving}
          isFitContent={true}
        />
        <span className='igc-edit-count'>
          {this.state.records.length} points, {glitchCount} suspicious
        </span>
      </div>
    );
  }

  renderPointEditor() {
    const record = this.getSelectedRecord();
    if (!record || !this.state.editValues) {
      return null;
    }

    return (
      <div
        className='igc-point-editor'
        ref={element => {
          this.pointEditorRef = element;
        }}
      >
        <div className='igc-point-editor-title'>
          Point {this.state.selectedIndex + 1}
          <span className='igc-point-editor-effective'>
            Effective altitude: {Math.round(record.altitude)} m
          </span>
        </div>

        <div className='igc-point-editor-fields'>
          <label className='igc-edit-field'>
            <span>Time (UTC)</span>
            <input
              type='text'
              name='time'
              value={this.state.editValues.time}
              onChange={this.handleInputChange}
              onFocus={this.handleInputFocus}
              onBlur={this.handleInputBlur}
            />
          </label>

          <label className='igc-edit-field'>
            <span>Latitude</span>
            <input
              type='number'
              step='0.000001'
              name='lat'
              value={this.state.editValues.lat}
              onChange={this.handleInputChange}
              onFocus={this.handleInputFocus}
              onBlur={this.handleInputBlur}
            />
          </label>

          <label className='igc-edit-field'>
            <span>Longitude</span>
            <input
              type='number'
              step='0.000001'
              name='lng'
              value={this.state.editValues.lng}
              onChange={this.handleInputChange}
              onFocus={this.handleInputFocus}
              onBlur={this.handleInputBlur}
            />
          </label>

          <label className='igc-edit-field'>
            <span>Pressure altitude (m)</span>
            <input
              type='number'
              step='1'
              name='pressureAltitude'
              value={this.state.editValues.pressureAltitude}
              onChange={this.handleInputChange}
              onFocus={this.handleInputFocus}
              onBlur={this.handleInputBlur}
            />
          </label>

          <label className='igc-edit-field'>
            <span>GPS altitude (m)</span>
            <input
              type='number'
              step='1'
              name='gpsAltitude'
              value={this.state.editValues.gpsAltitude}
              onChange={this.handleInputChange}
              onFocus={this.handleInputFocus}
              onBlur={this.handleInputBlur}
              disabled={!this.gpsAltIndexes}
            />
          </label>

          <label className='igc-edit-field igc-edit-field-raw'>
            <span>Raw B record</span>
            <input
              type='text'
              name='raw'
              className='igc-edit-raw'
              value={this.state.editValues.raw}
              onChange={this.handleRawChange}
              onFocus={this.handleInputFocus}
              onBlur={this.handleInputBlur}
            />
          </label>
        </div>

        <div className='igc-point-editor-note'>
          Effective altitude uses pressure altitude for the whole flight, or GPS altitude when pressure
          altitude data is missing. IGC altitudes are in meters.
        </div>

        {this.state.pointError && <div className='igc-edit-error'>{this.state.pointError}</div>}

        <div className='igc-point-editor-actions'>
          <Button
            caption='Apply point'
            onClick={this.handleApplyPoint}
            isEnabled={!this.state.isSaving}
            isFitContent={true}
          />
          <Button
            caption='Remove point'
            buttonStyle='warning'
            onClick={() => this.handleRemovePoint(this.state.selectedIndex)}
            isEnabled={this.state.records.length > 1 && !this.state.isSaving}
            isFitContent={true}
          />
        </div>
      </div>
    );
  }

  renderRecords(rows) {
    if (!rows.length) {
      return (
        <div className='igc-edit-empty'>
          {this.state.showOnlySuspicious
            ? 'No single-point altitude glitches left.'
            : 'No flight records found.'}
        </div>
      );
    }

    return (
      <FlightIgcRecordsTable
        rows={rows}
        selectedIndex={this.state.selectedIndex}
        hoveredIndex={this.state.hoveredIndex}
        filterKey={this.state.showOnlySuspicious ? 'suspicious' : 'all'}
        onSelect={this.handleSelectPoint}
        onRemove={this.handleRemovePoint}
      />
    );
  }

  render() {
    if (this.state.loadingError) {
      return this.renderError();
    }

    if (this.state.item === null) {
      return this.renderLoader();
    }

    if (!this.originalIgc && this.state.item.igc === undefined) {
      return this.renderLoader();
    }

    if (!this.originalIgc && !this.state.item.igc) {
      return this.renderNoIgc();
    }

    if (this.state.igcText === null) {
      return this.renderLoader();
    }

    const rows = this.getRows();
    const filteredRows = this.state.showOnlySuspicious
      ? rows.filter(row => row.isGlitch)
      : rows;
    const activeIndex = this.state.hoveredIndex !== null
      ? this.state.hoveredIndex
      : this.state.selectedIndex;
    const flightId = this.getFlightId();
    const flightTitle = Util.formatDateAndTime(this.state.item.date, this.state.item.time) || 'Flight';

    return (
      <View onStoreModified={this.handleStoreModified}>
        {this.renderMobileTopMenu()}
        {this.renderNavigationMenu()}

        <Section>
          <BreadCrumbs
            elements={[
              <Link to='/flights'>Flights</Link>,
              <Link to={`/flight/${flightId}`}>{flightTitle}</Link>,
              'Edit IGC'
            ]}
          />

          <SectionTitle>
            Edit IGC Track
          </SectionTitle>

          <div className='igc-edit-intro'>
            Fix a single-point altitude jump or remove a bad record. Points with altitude differences
            over {ALTITUDE_GLITCH_THRESHOLD} m on both sides are highlighted.
          </div>

          {this.renderProcessingError()}

          <SectionRow>
            {this.renderToolbar(rows)}
          </SectionRow>

          <SectionRow>
            <div className='igc-edit-visualization'>
              <FightMapAndCharts
                igc={this.state.igcText}
                siteId={this.state.item.siteId}
                highlightedIndex={activeIndex}
                onPointHover={this.handleChartHover}
                chartTypes={['altitude', 'lift']}
                chartRevision={this.state.chartRevision}
              />
            </div>
          </SectionRow>

          <SectionRow>
            {this.renderPointEditor()}
          </SectionRow>

          <SectionRow>
            {this.renderRecords(filteredRows)}
          </SectionRow>

          {this.renderDesktopButtons()}
        </Section>

        {this.renderMobileButtons()}
      </View>
    );
  }
}


FlightIgcEditView.propTypes = {
  match: shape({
    params: shape({
      id: string
    })
  }).isRequired
};
