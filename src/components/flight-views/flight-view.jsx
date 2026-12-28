import React from 'react';
import { bool, object, shape, string } from 'prop-types';
import { Link } from 'react-router-dom';
import Altitude from '../../utils/altitude';
import BreadCrumbs from '../common/bread-crumbs';
import Button from '../common/buttons/button';
import CesiumFlightMap from '../common/maps/cesium-flight-map';
import dataService from '../../services/data-service';
import DesktopBottomGrid from '../common/grids/desktop-bottom-grid';
import Distance from '../../utils/distance';
import ErrorBox from '../common/notice/error-box';
import FightMapAndCharts from './flight-map-and-charts';
import FlightCircleAnalysis from './flight-circle-analysis';
import FlightNoteModal from './flight-note-modal';
import FlightNotes from './flight-notes';
import FlightMedia from './flight-media';
import FlightMediaViewer from './flight-media-viewer';
import FlightXcAnalysis from './flight-xc-analysis';
import FlightModel from '../../models/flight';
import GroupModel from '../../models/group';
import igcService from '../../services/igc-service';
import MetricIcon from './metric-icon';
import MobileButton from '../common/buttons/mobile-button';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import RemarksRow from '../common/section/remarks-row';
import RowContent from '../common/section/row-content';
import TagsValue from '../common/section/tags-value';
import mediaService from '../../services/media-service';
import {
  getMediaListSummary,
  getMediaMarkerPoints
} from '../../utils/media';
import { saveAs } from 'file-saver';
import CollapsibleSection from '../common/section/collapsible-section';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionRow from '../common/section/section-row';
import SectionTitle from '../common/section/section-title';
import SiteModel from '../../models/site';
import Util from '../../utils/util';
import View from '../common/view';
import {
  addNoteSection,
  createNoteSection,
  getNotesForMedia,
  getNotesListSummary,
  parseNotes,
  removeNoteSection,
  removeMediaFromNoteAttachments,
  reorderNoteSection,
  sortNotesByTrackTime,
  updateNoteSection
} from '../../utils/flight-notes';
import {
  readFlightSectionOrder,
  reorderFlightSectionOrder,
  writeFlightSectionOrder
} from '../../utils/flight-sections';

require('./flight-view.less');


const TERRAIN_POLL_INTERVAL_MS = 5000;
const TERRAIN_POLL_MAX_DURATION_MS = 5 * 60 * 1000;
const XC_POLL_INTERVAL_MS = 2000;
const XC_POLL_MAX_DURATION_MS = 90 * 1000;


export default class FlightView extends React.Component {
  constructor(props) {
    props = props || {};
    super(props);
    const publicItem = props.isPublicMode && props.publicItem ? props.publicItem : null;
    this.state = {
      item: publicItem, // no data received
      loadingError: null,
      selectedThermalIndex: null,
      xcProfiles: null,
      xcLoading: false,
      xcCalculating: false,
      xcError: null,
      selectedXcProfileId: 'xcontest',
      isXcVisible: true,
      areNotePointsVisible: true,
      areMediaPointsVisible: true,
      focusPoint: null,
      noteModal: null,
      sectionOrder: readFlightSectionOrder(),
      dragSectionKey: null,
      dragOverSectionKey: null,
      media: null,
      mediaQuota: null,
      mediaLoading: false,
      mediaError: null,
      mediaViewerId: null,
      groups: []
    };
    this.groupsRequested = false;
    this.circleAnalysis = null;
    this.circleAnalysisIgc = null;
    this.xcLoadedFor = null;
    this.terrainPollTimer = null;
    this.terrainPollStartedAt = null;
    this.terrainPollFlightId = null;
    this.terrainPollGaveUpFor = null;
    this.xcPollTimer = null;
    this.xcPollStartedAt = null;
    this.mediaLoadedFor = null;
    this.mediaPointsMedia = null;
    this.mediaPointsCache = [];

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.pollTerrainProfile = this.pollTerrainProfile.bind(this);
    this.pollXcScores = this.pollXcScores.bind(this);
    this.handleEditItem = this.handleEditItem.bind(this);
    this.handleDownloadIGC = this.handleDownloadIGC.bind(this);
    this.handleGoToPrev = this.handleGoToPrev.bind(this);
    this.handleGoToNext = this.handleGoToNext.bind(this);
    this.handleThermalSelect = this.handleThermalSelect.bind(this);
    this.handleXcProfileSelect = this.handleXcProfileSelect.bind(this);
    this.handleXcVisibilityToggle = this.handleXcVisibilityToggle.bind(this);
    this.handleTrackPointClick = this.handleTrackPointClick.bind(this);
    this.handleChartPointClick = this.handleChartPointClick.bind(this);
    this.handleAddNote = this.handleAddNote.bind(this);
    this.handleEditNote = this.handleEditNote.bind(this);
    this.handleNoteMarkerClick = this.handleNoteMarkerClick.bind(this);
    this.handleReorderNote = this.handleReorderNote.bind(this);
    this.handleDeleteNote = this.handleDeleteNote.bind(this);
    this.handleCloseNoteModal = this.handleCloseNoteModal.bind(this);
    this.handleSaveNote = this.handleSaveNote.bind(this);
    this.handleJumpToPoint = this.handleJumpToPoint.bind(this);
    this.handleNotePointsVisibilityToggle = this.handleNotePointsVisibilityToggle.bind(this);
    this.handleSectionDragStart = this.handleSectionDragStart.bind(this);
    this.handleSectionDragOver = this.handleSectionDragOver.bind(this);
    this.handleSectionDragLeave = this.handleSectionDragLeave.bind(this);
    this.handleSectionDragDrop = this.handleSectionDragDrop.bind(this);
    this.handleSectionDragEnd = this.handleSectionDragEnd.bind(this);
    this.renderFlightSections = this.renderFlightSections.bind(this);
    this.handleMediaAdded = this.handleMediaAdded.bind(this);
    this.handleMediaUpdated = this.handleMediaUpdated.bind(this);
    this.handleMediaDeleted = this.handleMediaDeleted.bind(this);
    this.handleOpenMedia = this.handleOpenMedia.bind(this);
    this.handleCloseMediaViewer = this.handleCloseMediaViewer.bind(this);
    this.handleOpenMediaNote = this.handleOpenMediaNote.bind(this);
    this.handleMediaMarkerClick = this.handleMediaMarkerClick.bind(this);
    this.handleMediaPointsVisibilityToggle = this.handleMediaPointsVisibilityToggle.bind(this);
    this.handleRetryMedia = this.handleRetryMedia.bind(this);
  }

  componentDidMount() {
    if (this.props.isPublicMode && this.state.item) {
      const item = this.state.item;
      this.loadMedia(item.id);
      this.loadXcScores(item.id);
      this.updateTerrainPolling(item);
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.match.params.id !== this.props.match.params.id) {
      this.stopTerrainPolling();
      this.stopXcPolling();
      this.xcLoadedFor = null;
      this.handleStoreModified();
    }
  }

  componentWillUnmount() {
    this.stopTerrainPolling();
    this.stopXcPolling();
  }

  /**
   * Once store data was modified or on initial rendering,
   * requests for presentational data form the Model
   * and updates component's state
   */
  handleStoreModified() {
    if (this.props.isPublicMode) {
      return;
    }
    const storeContent = FlightModel.getItemOutput(this.props.match.params.id);

    if (storeContent && storeContent.error) {
      this.setState({ loadingError: storeContent.error });
    } else {
      if (storeContent && storeContent.visibility === 'groups' && !this.groupsRequested) {
        this.groupsRequested = true;
        GroupModel.loadList()
          .then(response => {
            this.setState({ groups: (response && response.groups) || [] });
          })
          .catch(() => {});
      }
      // Keep the selected thermal across terrain refinement updates.
      const isSameItem = this.state.item && storeContent &&
        this.state.item.id === storeContent.id;
      const flightId = storeContent ? storeContent.id : null;
      const mediaFlightChanged = Boolean(
        flightId && String(this.mediaLoadedFor) !== String(flightId)
      );

      this.setState({
        item: storeContent,
        loadingError: null,
        selectedThermalIndex: isSameItem ? this.state.selectedThermalIndex : null,
        focusPoint: isSameItem ? this.state.focusPoint : null,
        noteModal: isSameItem ? this.state.noteModal : null,
        media: mediaFlightChanged ? null : this.state.media,
        mediaQuota: mediaFlightChanged ? null : this.state.mediaQuota,
        mediaError: mediaFlightChanged ? null : this.state.mediaError,
        mediaViewerId: mediaFlightChanged ? null : this.state.mediaViewerId
      }, () => {
        if (flightId && !this.props.isReplayOnly) {
          this.loadMedia(flightId);
        }
      });

      if (!this.props.isReplayOnly) {
        this.loadXcScores(this.props.match.params.id);
      }
    }

    this.updateTerrainPolling(storeContent);
  }

  handleXcProfileSelect(profileId) {
    this.setState({ selectedXcProfileId: profileId });
  }

  handleXcVisibilityToggle() {
    this.setState(prevState => ({ isXcVisible: !prevState.isXcVisible }));
  }

  handleThermalSelect(index) {
    this.setState(prevState => ({
      selectedThermalIndex: prevState.selectedThermalIndex === index ? null : index
    }));
  }

  handleTrackPointClick(pointIndex, shouldPan = false) {
    if (!this.canEditNotes() || !this.state.item.igc) {
      return;
    }
    this.setState(prevState => ({
      selectedThermalIndex: null,
      focusPoint: {
        index: pointIndex,
        pan: Boolean(shouldPan),
        revision: prevState.focusPoint ? prevState.focusPoint.revision + 1 : 1
      },
      noteModal: { pointIndex }
    }));
  }

  handleChartPointClick(pointIndex) {
    this.handleTrackPointClick(pointIndex, true);
  }

  handleAddNote() {
    if (!this.canEditNotes()) {
      return;
    }
    this.setState({ noteModal: { pointIndex: null } });
  }

  handleEditNote(note) {
    if (!this.canEditNotes()) {
      return;
    }
    this.setState({ noteModal: { pointIndex: note.pointIndex, note } });
  }

  handleNoteMarkerClick(noteId) {
    const item = this.state.item;
    if (!item || item.notes === undefined) {
      return;
    }
    const note = parseNotes(item.notes).sections.find(section => section.id === noteId);
    if (!note) {
      return;
    }
    if (this.canEditNotes()) {
      this.handleEditNote(note);
      return;
    }
    this.setState({ noteModal: { pointIndex: note.pointIndex, note, isReadOnly: true } });
  }

  handleReorderNote(noteId, targetIndex) {
    const item = this.state.item;
    if (!item || item.notes === undefined || !this.canEditNotes()) {
      return;
    }
    const nextNotes = reorderNoteSection(item.notes, noteId, targetIndex);
    this.setState({ item: Object.assign({}, item, { notes: nextNotes }) });
    FlightModel
      .saveNotes(item.id, nextNotes)
      .catch(() => this.handleStoreModified());
  }

  handleDeleteNote() {
    const item = this.state.item;
    const note = this.state.noteModal && this.state.noteModal.note;
    if (!item || item.notes === undefined || !note || !this.canEditNotes()) {
      return Promise.reject(new Error('Couldn\'t delete the note.'));
    }
    const nextNotes = removeNoteSection(item.notes, note.id);
    this.setState({ item: Object.assign({}, item, { notes: nextNotes }) });
    return FlightModel
      .saveNotes(item.id, nextNotes)
      .catch(error => {
        this.handleStoreModified();
        throw error;
      });
  }

  handleCloseNoteModal() {
    this.setState({ noteModal: null });
  }

  handleSaveNote({ pointIndex, time, title, text, attachments }) {
    const item = this.state.item;
    if (!item || item.notes === undefined) {
      return Promise.reject(new Error('Flight notes are still loading.'));
    }

    const editingNote = this.state.noteModal && this.state.noteModal.note;
    if (editingNote) {
      const changes = {
        title,
        text,
        time: time || editingNote.time
      };
      if (attachments !== undefined) {
        changes.attachments = attachments;
      }
      const nextNotes = sortNotesByTrackTime(updateNoteSection(item.notes, editingNote.id, changes));
      return FlightModel.saveNotes(item.id, nextNotes);
    }

    const section = createNoteSection({
      pointIndex,
      time,
      title,
      text,
      attachments
    });
    const nextNotes = sortNotesByTrackTime(addNoteSection(item.notes, section));
    return FlightModel.saveNotes(item.id, nextNotes);
  }

  handleNotePointsVisibilityToggle() {
    this.setState(prevState => ({
      areNotePointsVisible: !prevState.areNotePointsVisible
    }));
  }

  handleRetryMedia() {
    const item = this.state.item;
    if (!item) {
      return;
    }
    this.mediaLoadedFor = null;
    this.loadMedia(item.id);
  }

  handleMediaAdded(media, quota, uploadFlightId) {
    if (!media) {
      return;
    }
    const currentItem = this.state.item;
    if (uploadFlightId !== undefined && uploadFlightId !== null &&
      (!currentItem || String(currentItem.id) !== String(uploadFlightId))
    ) {
      return;
    }
    this.setState(prevState => {
      if (uploadFlightId !== undefined && uploadFlightId !== null &&
        (!prevState.item || String(prevState.item.id) !== String(uploadFlightId))
      ) {
        return null;
      }
      return {
        media: (prevState.media || []).concat(media),
        mediaQuota: quota || prevState.mediaQuota,
        mediaError: null
      };
    }, () => {
      const item = this.state.item;
      if (item && (uploadFlightId === undefined || uploadFlightId === null ||
        String(item.id) === String(uploadFlightId))
      ) {
        dataService.updateFlightListSummary(item.id, getMediaListSummary(this.state.media));
      }
    });
  }

  handleMediaUpdated(media, quota) {
    if (!media) {
      return;
    }
    this.setState(prevState => ({
      media: (prevState.media || []).map(item => (
        String(item.id) === String(media.id) ? media : item
      )),
      mediaQuota: quota || prevState.mediaQuota
    }), () => {
      const item = this.state.item;
      if (item) {
        dataService.updateFlightListSummary(item.id, getMediaListSummary(this.state.media));
      }
    });
  }

  handleMediaDeleted(response) {
    const media = response && response.media;
    if (!media) {
      return;
    }
    const mediaId = media.id;
    const item = this.state.item;
    const nextNotes = response.flightNotes || (item
      ? removeMediaFromNoteAttachments(item.notes, mediaId)
      : null);

    this.setState(prevState => ({
      media: (prevState.media || []).filter(entry => String(entry.id) !== String(mediaId)),
      mediaQuota: response.quota || prevState.mediaQuota,
      mediaViewerId: String(prevState.mediaViewerId) === String(mediaId)
        ? null
        : prevState.mediaViewerId,
      item: prevState.item && response.flightNotes
        ? Object.assign({}, prevState.item, { notes: response.flightNotes })
        : prevState.item
    }), () => {
      const currentItem = this.state.item;
      if (currentItem) {
        const summary = getMediaListSummary(this.state.media);
        if (response.flightNotes) {
          Object.assign(summary, getNotesListSummary(nextNotes));
        }
        dataService.updateFlightListSummary(currentItem.id, summary);
      }
    });

    if (item && response.flightNotes) {
      dataService.updateFlightNotes(item.id, nextNotes);
    }
  }

  handleOpenMedia(mediaId) {
    const mediaList = this.state.media || [];
    const media = mediaList.find(entry => String(entry.id) === String(mediaId));
    if (media) {
      this.setState({ mediaViewerId: media.id });
    }
  }

  handleCloseMediaViewer() {
    this.setState({ mediaViewerId: null });
  }

  handleOpenMediaNote(noteId) {
    this.setState({ mediaViewerId: null }, () => {
      this.handleNoteMarkerClick(noteId);
    });
  }

  handleMediaMarkerClick(mediaId) {
    this.handleOpenMedia(mediaId);
  }

  handleMediaPointsVisibilityToggle() {
    this.setState(prevState => ({
      areMediaPointsVisible: !prevState.areMediaPointsVisible
    }));
  }

  handleJumpToPoint(index) {
    this.setState(prevState => ({
      selectedThermalIndex: null,
      focusPoint: {
        index,
        pan: true,
        revision: prevState.focusPoint ? prevState.focusPoint.revision + 1 : 1
      }
    }));

    setTimeout(() => {
      const target = document.querySelector(
        '.flight-sections .collapsible-section[data-section-key="map"]'
      ) || document.querySelector('.flight-sections');
      if (target && target.scrollIntoView) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 0);
  }

  handleGoToListView() {
    navigationService.goToListView(FlightModel.keys.plural);
  }

  handleEditItem() {
    navigationService.goToEditView(FlightModel.keys.single, this.props.match.params.id);
  }

  handleDownloadIGC() {
    let filename = this.state.item.igcFileName;
    // fall back to guessed name in standard format
    if (!filename) {
      filename = igcService.composeIGCFileName(this.state.item.igc, this.state.item.date);
    }
    const blob = new Blob([ this.state.item.igc ], { type: 'text/plain;charset=utf-8' });
    saveAs(blob, filename);
  }

  handleGoToPrev() {
    const ids = this.getNeighborFlightIds();
    const currentId = this.props.match.params.id;
    const idx = ids.indexOf(currentId);
    if (idx > 0) {
      navigationService.goToItemView(FlightModel.keys.single, ids[idx - 1]);
    }
  }

  handleGoToNext() {
    const ids = this.getNeighborFlightIds();
    const currentId = this.props.match.params.id;
    const idx = ids.indexOf(currentId);
    if (idx >= 0 && idx < ids.length - 1) {
      navigationService.goToItemView(FlightModel.keys.single, ids[idx + 1]);
    }
  }

  /**
   * @param {object|null} item
   * @returns {boolean} - whether the terrain profile is still being refined
   */
  handleSectionDragStart(event, sectionKey) {
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      // Firefox needs data to be set for dragging to start.
      event.dataTransfer.setData('text/plain', sectionKey);
    }
    this.setState({ dragSectionKey: sectionKey, dragOverSectionKey: null });
  }

  handleSectionDragOver(event, sectionKey) {
    if (!this.state.dragSectionKey) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.state.dragOverSectionKey !== sectionKey) {
      this.setState({ dragOverSectionKey: sectionKey });
    }
  }

  handleSectionDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      this.setState({ dragOverSectionKey: null });
    }
  }

  handleSectionDragDrop(event, targetKey) {
    event.preventDefault();
    const fromKey = this.state.dragSectionKey;
    this.setState({ dragSectionKey: null, dragOverSectionKey: null });
    if (!fromKey || fromKey === targetKey) {
      return;
    }
    const nextOrder = reorderFlightSectionOrder(this.state.sectionOrder, fromKey, targetKey);
    writeFlightSectionOrder(nextOrder);
    this.setState({ sectionOrder: nextOrder });
  }

  handleSectionDragEnd() {
    this.setState({ dragSectionKey: null, dragOverSectionKey: null });
  }

  loadMedia(flightId) {
    if (!flightId || this.props.isReplayOnly) {
      return;
    }
    const key = String(flightId);
    if (String(this.mediaLoadedFor) === key && !this.state.mediaError) {
      return;
    }
    this.mediaLoadedFor = key;
    this.setState({ mediaLoading: true, mediaError: null });
    mediaService
      .fetchFlightMedia(flightId)
      .then(response => {
        if (String(this.mediaLoadedFor) !== key) {
          return;
        }
        if (response && response.error) {
          throw response.error;
        }
        this.setState({
          media: response.media || [],
          mediaQuota: response.quota || null,
          mediaLoading: false,
          mediaError: null
        });
      })
      .catch(error => {
        if (String(this.mediaLoadedFor) !== key) {
          return;
        }
        this.setState({
          mediaLoading: false,
          mediaError: error || new Error('Couldn\'t load media.')
        });
      });
  }

  isOwnFlight() {
    const item = this.state.item;
    const pilot = dataService.store && dataService.store.pilot;
    return Boolean(
      !this.props.isPublicMode &&
      item &&
      pilot &&
      item.pilotId === pilot.id
    );
  }

  canEditMedia() {
    return Boolean(
      this.isOwnFlight() &&
      this.state.item
    );
  }

  canEditNotes() {
    const item = this.state.item;
    return Boolean(
      this.isOwnFlight() &&
      item &&
      item.notes !== undefined
    );
  }

  getMediaPoints() {
    if (this.mediaPointsMedia === this.state.media) {
      return this.mediaPointsCache;
    }
    this.mediaPointsMedia = this.state.media;
    this.mediaPointsCache = getMediaMarkerPoints(this.state.media);
    return this.mediaPointsCache;
  }

  isTerrainProfileIncomplete(item) {
    return Boolean(item && item.igc &&
      (!item.terrainProfile || item.terrainProfile.complete !== true));
  }

  /**
   * Starts polling the terrain profile endpoint while the server refines it in
   * the background. Every response refreshes the charts and the 3D terrain.
   * @param {object|null} item
   */
  updateTerrainPolling(item) {
    const flightId = item ? item.id : null;
    if (!this.isTerrainProfileIncomplete(item) ||
      (flightId !== null && this.terrainPollGaveUpFor === flightId)
    ) {
      this.stopTerrainPolling();
      return;
    }

    if (this.terrainPollTimer && this.terrainPollFlightId === flightId) {
      return;
    }

    this.stopTerrainPolling();
    this.terrainPollFlightId = flightId;
    this.terrainPollStartedAt = Date.now();
    this.terrainPollTimer = setInterval(this.pollTerrainProfile, TERRAIN_POLL_INTERVAL_MS);
  }

  pollTerrainProfile() {
    const flightId = this.terrainPollFlightId;
    if (flightId === null || Date.now() - this.terrainPollStartedAt > TERRAIN_POLL_MAX_DURATION_MS) {
      if (flightId !== null && Date.now() - this.terrainPollStartedAt > TERRAIN_POLL_MAX_DURATION_MS) {
        this.terrainPollGaveUpFor = flightId;
      }
      this.stopTerrainPolling();
      return;
    }

    dataService
      .fetchFlightTerrain(flightId)
      .then(response => {
        if (this.terrainPollFlightId !== flightId) {
          return;
        }
        if (this.props.isPublicMode && response && !response.error) {
          const item = this.state.item;
          if (item && String(item.id) === String(flightId)) {
            const updates = {
              terrainRefinementProgress: response.progress
            };
            if (response.terrainProfile) {
              updates.terrainProfile = response.terrainProfile;
            }
            if (response.altitudeAboveGround !== null &&
              response.altitudeAboveGround !== undefined
            ) {
              updates.altitudeAboveGround = response.altitudeAboveGround;
            }
            this.setState({ item: Object.assign({}, item, updates) });
          }
        }
        // Some flights have no usable profile; stop polling after a failure
        // and remember the flight so store events don't restart it.
        if (!response || response.error || response.complete) {
          if (!response || response.error) {
            this.terrainPollGaveUpFor = flightId;
          }
          this.stopTerrainPolling();
        }
      })
      .catch(() => {
        if (this.terrainPollFlightId !== flightId) {
          return;
        }
        this.terrainPollGaveUpFor = flightId;
        this.stopTerrainPolling();
      });
  }

  stopTerrainPolling() {
    if (this.terrainPollTimer) {
      clearInterval(this.terrainPollTimer);
      this.terrainPollTimer = null;
    }
    this.terrainPollFlightId = null;
  }

  stopXcPolling() {
    if (this.xcPollTimer) {
      clearInterval(this.xcPollTimer);
      this.xcPollTimer = null;
    }
  }

  startXcPolling(flightId) {
    if (this.xcPollTimer) {
      return;
    }
    this.xcPollStartedAt = Date.now();
    this.xcPollTimer = setInterval(() => this.pollXcScores(flightId), XC_POLL_INTERVAL_MS);
  }

  applyXcResponse(flightId, response) {
    if (this.xcLoadedFor !== flightId) {
      return;
    }

    const profiles = response && response.profiles !== undefined ? response.profiles : null;
    if (profiles !== null) {
      this.stopXcPolling();
      const selectedProfile = (profiles || []).find(({ id }) => id === 'xcontest') || (profiles || [])[0];
      this.setState({
        xcProfiles: profiles,
        xcLoading: false,
        xcCalculating: false,
        xcError: null,
        selectedXcProfileId: selectedProfile ? selectedProfile.id : null
      });
      return;
    }

    const calculating = Boolean(response && response.calculating);
    this.setState({
      xcProfiles: null,
      xcLoading: false,
      xcCalculating: calculating,
      xcError: null
    });
    if (calculating) {
      this.startXcPolling(flightId);
    } else {
      this.stopXcPolling();
    }
  }

  pollXcScores(flightId) {
    if (this.xcLoadedFor !== flightId ||
      Date.now() - this.xcPollStartedAt > XC_POLL_MAX_DURATION_MS
    ) {
      this.stopXcPolling();
      if (this.xcLoadedFor === flightId) {
        this.setState({ xcCalculating: false });
      }
      return;
    }

    dataService
      .fetchFlightXcScores(flightId)
      .then(response => this.applyXcResponse(flightId, response))
      .catch(error => {
        if (this.xcLoadedFor !== flightId) {
          return;
        }
        this.stopXcPolling();
        this.setState({
          xcProfiles: null,
          xcLoading: false,
          xcCalculating: false,
          xcError: error
        });
      });
  }

  loadXcScores(flightId) {
    if (this.xcLoadedFor === flightId) {
      return;
    }

    this.stopXcPolling();
    this.xcLoadedFor = flightId;
    this.setState({
      xcProfiles: null,
      xcLoading: true,
      xcCalculating: false,
      xcError: null,
      selectedXcProfileId: 'xcontest'
    });

    dataService
      .fetchFlightXcScores(flightId)
      .then(response => this.applyXcResponse(flightId, response))
      .catch(error => {
        if (this.xcLoadedFor !== flightId) {
          return;
        }

        this.setState({
          xcProfiles: null,
          xcLoading: false,
          xcCalculating: false,
          xcError: error
        });
      });
  }

  getCircleAnalysis() {
    const item = this.state.item;
    if (!item || !item.igc) {
      this.circleAnalysis = null;
      this.circleAnalysisIgc = null;
      return null;
    }

    if (this.circleAnalysis && this.circleAnalysisIgc === item.igc) {
      return this.circleAnalysis;
    }

    try {
      const { flightPoints } = igcService.getIgcTrackDetails(item.igc);
      this.circleAnalysis = igcService.getCircleAnalysis(flightPoints);
      this.circleAnalysisIgc = item.igc;
      return this.circleAnalysis;
    } catch (error) {
      this.circleAnalysis = null;
      this.circleAnalysisIgc = null;
      return null;
    }
  }

  getFlightStartCoords() {
    const item = this.state.item;
    if (!item) {
      return null;
    }

    if (item.igc) {
      if (this.startCoordsIgc !== item.igc) {
        this.startCoordsIgc = item.igc;
        this.startCoordsFromIgc = null;
        try {
          const trackDetails = igcService.getIgcTrackDetails(item.igc);
          const firstPoint = trackDetails.flightPoints && trackDetails.flightPoints[0];
          if (firstPoint && Number.isFinite(firstPoint.lat) && Number.isFinite(firstPoint.lng)) {
            this.startCoordsFromIgc = { lat: firstPoint.lat, lng: firstPoint.lng };
          }
        } catch (error) {
          this.startCoordsFromIgc = null;
        }
      }
      if (this.startCoordsFromIgc) {
        return this.startCoordsFromIgc;
      }
    }

    if (item.site && item.site.lat !== null && item.site.lat !== undefined &&
      item.site.lng !== null && item.site.lng !== undefined
    ) {
      return { lat: Number(item.site.lat), lng: Number(item.site.lng) };
    }

    if (item.siteId && !this.props.isPublicMode) {
      return SiteModel.getLatLng(item.siteId);
    }
    return null;
  }

  getNeighborFlightIds() {
    try {
      const saved = localStorage.getItem('koifly-last-flight-list');
      if (saved) {
        const ids = JSON.parse(saved);
        if (Array.isArray(ids)) {
          return ids.map(id => String(id));
        }
      }
    } catch (e) { /* ignore */ }
    return [];
  }

  getNavigationState() {
    if (this.props.isPublicMode && !this.props.isNavigationEnabled) {
      return { isAvailable: false, hasPrev: false, hasNext: false };
    }
    const ids = this.getNeighborFlightIds();
    const currentId = this.props.match.params.id;
    const idx = ids.indexOf(currentId);

    return {
      isAvailable: ids.length > 0,
      hasPrev: idx > 0,
      hasNext: idx >= 0 && idx < ids.length - 1
    };
  }

  getSelectedXcProfile() {
    const profiles = this.state.xcProfiles || [];
    const selected = profiles.find(({ id }) => id === this.state.selectedXcProfileId);
    return selected || profiles[0] || null;
  }

  getSectionDragProps(sectionKey) {
    return {
      isDraggable: true,
      isDragging: this.state.dragSectionKey === sectionKey,
      isDropTarget: this.state.dragOverSectionKey === sectionKey &&
        this.state.dragSectionKey !== sectionKey,
      onDragStart: event => this.handleSectionDragStart(event, sectionKey),
      onDragEnd: this.handleSectionDragEnd,
      onDragOver: event => this.handleSectionDragOver(event, sectionKey),
      onDragLeave: this.handleSectionDragLeave,
      onDrop: event => this.handleSectionDragDrop(event, sectionKey)
    };
  }

  getViewComponent() {
    return this.props.isPublicMode ? 'div' : View;
  }

  getViewProps(error) {
    if (this.props.isPublicMode) {
      return { className: 'public-flight-view' };
    }
    return {
      onStoreModified: this.handleStoreModified,
      error
    };
  }

  getVisibilityLabel(item) {
    const visibility = item.visibility || 'me';
    if (visibility === 'public') {
      return 'Public';
    }
    if (visibility === 'groups') {
      const groupIds = item.groupIds || [];
      const groupsById = {};
      (this.state.groups || []).forEach(group => {
        groupsById[String(group.id)] = group.name;
      });
      const names = groupIds
        .map(groupId => groupsById[String(groupId)])
        .filter(Boolean);
      if (names.length) {
        return `Groups: ${names.join(', ')}`;
      }
      return groupIds.length ? `Groups (${groupIds.length})` : 'Groups';
    }
    return 'Me only';
  }

  renderNavigationMenu() {
    if (this.props.isPublicMode) {
      return null;
    }
    return <NavigationMenu currentView={FlightModel.getModelKey()}/>;
  }

  renderSimpleLayout(children) {
    const ViewComponent = this.getViewComponent();
    return (
      <ViewComponent {...this.getViewProps(this.state.loadingError)}>
        <MobileTopMenu
          leftButtonCaption={this.props.isPublicMode ? undefined : 'Back'}
          onLeftClick={this.props.isPublicMode ? undefined : this.handleGoToListView}
        />
        {this.renderNavigationMenu()}
        {children}
      </ViewComponent>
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

  renderMobileTopMenu() {
    if (this.props.isPublicMode) {
      return <MobileTopMenu header='Flight'/>;
    }
    const isOwnItem = this.isOwnFlight();
    return (
      <MobileTopMenu
        leftButtonCaption='Back'
        rightButtonCaption={isOwnItem ? 'Edit' : undefined}
        onLeftClick={this.handleGoToListView}
        onRightClick={isOwnItem ? this.handleEditItem : undefined}
      />
    );
  }

  renderDownloadIGCButton() {
    if (!this.state.item.igc) {
      return;
    }

    return (
      <DesktopBottomGrid
        leftElements={[
          <Button
            key='download-igc'
            caption='Download IGC'
            onClick={this.handleDownloadIGC}
          />
        ]}
      />
    );
  }

  renderMobileButtons() {
    if (!this.state.item.igc) {
      return null;
    }

    return (
      <div>
        <MobileButton
          key='download-igc'
          caption='Download IGC'
          onClick={this.handleDownloadIGC}
        />
      </div>
    );
  }

  renderArrow(direction) {
    const { isAvailable, hasPrev, hasNext } = this.getNavigationState();
    if (!isAvailable) {
      return null;
    }

    const isPrev = direction === 'prev';

    return (
      <button
        className='flight-navigation-arrow'
        type='button'
        disabled={isPrev ? !hasPrev : !hasNext}
        onClick={isPrev ? this.handleGoToPrev : this.handleGoToNext}
      >
        {isPrev ? '\u2039' : '\u203a'}
      </button>
    );
  }

  renderMetric(content, key) {
    return <SectionRow key={key}>{content}</SectionRow>;
  }

  renderFlightMetrics() {
    const item = this.state.item;
    const metrics = [];

    metrics.push(this.renderMetric(
      <RowContent
        icon={<MetricIcon name='flightNumber'/>}
        label='Flight number:'
        value={[
          Util.addOrdinalSuffix(item.flightNum),
          ', in ',
          Util.getDateYear(item.date).toString(),
          ': ',
          Util.addOrdinalSuffix(item.flightNumYear)
        ].join('')}
      />,
      'flight-number'
    ));

    metrics.push(this.renderMetric(
      <RowContent
        icon={<MetricIcon name='glider'/>}
        label='Glider:'
        value={item.gliderId
          ? (
            <Link
              className='flight-detail-link'
              to={`/glider/${item.gliderId}`}
            >
              {Util.formatText(item.gliderName)}
            </Link>
          )
          : Util.formatText(item.gliderName)}
      />,
      'glider'
    ));

    metrics.push(this.renderMetric(
      <RowContent
        icon={<MetricIcon name='airtime'/>}
        label='Airtime:'
        value={Util.formatTime(item.airtime)}
      />,
      'airtime'
    ));

    if (item.xcDistance !== null && item.xcDistance !== undefined) {
      metrics.push(this.renderMetric(
        <RowContent
          icon={<MetricIcon name='xcDistance'/>}
          label='XC distance:'
          value={Util.formatText(Distance.formatDistance(item.xcDistance))}
        />,
        'xc-distance'
      ));
    }

    if (item.groundDistance !== null) {
      metrics.push(this.renderMetric(
        <RowContent
          icon={<MetricIcon name='groundDistance'/>}
          label='Ground distance:'
          value={Util.formatText(Distance.formatDistance(item.groundDistance))}
        />,
        'ground-distance'
      ));
    }

    if (item.averageGroundSpeed !== null) {
      metrics.push(this.renderMetric(
        <RowContent
          icon={<MetricIcon name='groundSpeed'/>}
          label='Average ground speed:'
          value={Util.formatText(Distance.formatSpeed(item.averageGroundSpeed))}
        />,
        'ground-speed'
      ));
    }

    metrics.push(this.renderMetric(
      <RowContent
        icon={<MetricIcon name='maxAltitude'/>}
        label='Max altitude:'
        value={Altitude.formatAltitude(item.altitude)}
      />,
      'max-altitude'
    ));

    metrics.push(this.renderMetric(
      <RowContent
        icon={<MetricIcon name='aboveLaunch'/>}
        label='Above launch:'
        value={Altitude.formatAltitudeAboveLaunch(item.altitudeAboveLaunch)}
      />,
      'above-launch'
    ));

    if (item.terrainProfile && item.terrainProfile.maxAgl !== null &&
      item.terrainProfile.maxAgl !== undefined
    ) {
      metrics.push(this.renderMetric(
        <RowContent
          icon={<MetricIcon name='aboveLaunch'/>}
          label='Max above ground:'
          value={Altitude.formatAltitude(Altitude.getAltitudeInPilotUnits(item.terrainProfile.maxAgl))}
        />,
        'max-agl'
      ));
    }

    if (item.altitudeGain !== null) {
      metrics.push(this.renderMetric(
        <RowContent
          icon={<MetricIcon name='altitudeGain'/>}
          label='Altitude gain:'
          value={Altitude.formatAltitude(item.altitudeGain)}
        />,
        'altitude-gain'
      ));
    }

    if (item.launchType === 'winch' && item.towClimb !== null) {
      metrics.push(this.renderMetric(
        <RowContent
          icon={<MetricIcon name='towClimb'/>}
          label='Tow climb:'
          value={Altitude.formatAltitude(item.towClimb)}
        />,
        'tow-climb'
      ));
    }

    if (item.launchType === 'winch' && item.towTime !== null) {
      metrics.push(this.renderMetric(
        <RowContent
          icon={<MetricIcon name='towTime'/>}
          label='Tow time:'
          value={Util.formatDuration(item.towTime)}
        />,
        'tow-time'
      ));
    }

    return <div className='flight-metrics flight-metrics-grid'>{metrics}</div>;
  }

  renderBreadCrumbs(flightName) {
    if (this.props.isPublicMode && !this.props.isNavigationEnabled) {
      return null;
    }
    return (
      <div className='flight-navigation'>
        {this.renderArrow('prev')}
        <BreadCrumbs
          elements={[
            <Link to='/flights'>Flights</Link>,
            flightName
          ]}
        />
        {this.renderArrow('next')}
      </div>
    );
  }


  renderTerrainRefinementNotice() {
    if (!this.isTerrainProfileIncomplete(this.state.item)) {
      return null;
    }

    const progress = this.state.item.terrainRefinementProgress;
    const progressText = Number.isFinite(progress) ? ` ${progress}%` : '';

    return (
      <div className='terrain-refinement-notice'>
        Terrain resolution improving…{progressText}
      </div>
    );
  }

  renderReplayOnly() {
    let content;

    if (this.state.loadingError) {
      content = (
        <ErrorBox
          error={this.state.loadingError}
          onTryAgain={this.handleStoreModified}
        />
      );
    } else if (this.state.item === null) {
      content = <SectionLoader/>;
    } else if (!this.state.item.igc) {
      content = <div className='flight-replay-empty'>This flight has no IGC track to replay.</div>;
    } else {
      let trackDetails = null;
      try {
        trackDetails = igcService.getIgcTrackDetails(this.state.item.igc);
      } catch (error) {
        trackDetails = null;
      }

      content = trackDetails
        ? (
          <CesiumFlightMap
            flightPoints={trackDetails.flightPoints}
            flightTime={this.state.item.time}
            isPopoutEnabled={false}
            terrainProfile={this.state.item.terrainProfile}
          />
        )
        : <div className='flight-replay-empty'>Unable to parse the flight track.</div>;
    }

    const ViewComponent = this.getViewComponent();
    return (
      <ViewComponent {...this.getViewProps(this.state.loadingError)}>
        <div className='flight-replay-only'>
          {content}
          {this.renderTerrainRefinementNotice()}
        </div>
      </ViewComponent>
    );
  }

  renderSiteDetails() {
    const item = this.state.item;
    const site = item && item.site;
    if (!site) {
      return null;
    }
    const hasCoords = site.lat !== null && site.lat !== undefined &&
      site.lng !== null && site.lng !== undefined;
    const coordinates = hasCoords
      ? Util.coordinatesToString({ lat: Number(site.lat), lng: Number(site.lng) })
      : '—';

    return (
      <React.Fragment>
        <SectionRow>
          <RowContent
            label='Site location:'
            value={Util.formatText(site.location)}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Launch altitude:'
            value={Altitude.formatAltitude(
              Altitude.getAltitudeInPilotUnits(site.launchAltitude)
            )}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Launch type:'
            value={site.launchType === 'winch' ? 'Winch tow' : 'Foot launch'}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Site coordinates:'
            value={coordinates}
          />
        </SectionRow>
        <SectionRow>
          <RowContent
            label='Site tags:'
            value={<TagsValue tags={site.tags}/>}
          />
        </SectionRow>
      </React.Fragment>
    );
  }

  renderFlightSections({ mapContent, chartsContent, siteMap }) {
    const item = this.state.item;
    if (!item) {
      return null;
    }
    const circleAnalysis = this.getCircleAnalysis();

    const sections = {
      baseStats: (
        <CollapsibleSection
          key='baseStats'
          title='Base stats'
          sectionKey='baseStats'
          {...this.getSectionDragProps('baseStats')}
        >
          {this.renderFlightMetrics()}

          <SectionRow>
            <RowContent
              label='Tags:'
              value={<TagsValue tags={item.tags}/>}
            />
          </SectionRow>

          <SectionRow>
            <RowContent
              label='Visibility:'
              value={this.getVisibilityLabel(item)}
            />
          </SectionRow>

          {this.renderSiteDetails()}

          <RemarksRow value={item.remarks} isMarkdown={true}/>
        </CollapsibleSection>
      ),
      inflightNotes: (
        <FlightNotes
          key='inflightNotes'
          notes={item.notes}
          igc={item.igc}
          flightTime={item.time}
          terrainProfile={item.terrainProfile}
          media={this.state.media}
          canEdit={this.canEditNotes()}
          onAddNote={this.handleAddNote}
          onEditNote={this.handleEditNote}
          onJumpToPoint={this.handleJumpToPoint}
          onOpenMedia={this.handleOpenMedia}
          onReorderNote={this.handleReorderNote}
          sectionProps={this.getSectionDragProps('inflightNotes')}
        />
      ),
      media: (
        <FlightMedia
          key='media'
          flightId={item.id}
          canEdit={this.canEditMedia()}
          media={this.state.media}
          quota={this.state.mediaQuota}
          isLoading={this.state.mediaLoading}
          error={this.state.mediaError}
          notes={item.notes}
          onMediaAdded={this.handleMediaAdded}
          onMediaUpdated={this.handleMediaUpdated}
          onMediaDeleted={this.handleMediaDeleted}
          onOpenMedia={this.handleOpenMedia}
          onOpenNote={this.handleOpenMediaNote}
          onRetryLoad={this.handleRetryMedia}
          flightDate={item.date}
          flightTime={item.time}
          startCoords={this.getFlightStartCoords()}
          sectionProps={this.getSectionDragProps('media')}
        />
      ),
      xcScore: (
        <FlightXcAnalysis
          key='xcScore'
          profiles={this.state.xcProfiles}
          isLoading={this.state.xcLoading}
          isCalculating={this.state.xcCalculating}
          error={this.state.xcError}
          selectedProfileId={this.state.selectedXcProfileId}
          onSelectProfile={this.handleXcProfileSelect}
          sectionProps={this.getSectionDragProps('xcScore')}
        />
      ),
      thermals: circleAnalysis ? (
        <FlightCircleAnalysis
          key='thermals'
          sectionKey='thermals'
          analysis={circleAnalysis}
          selectedThermalIndex={this.state.selectedThermalIndex}
          onSelectThermal={this.handleThermalSelect}
          sectionProps={this.getSectionDragProps('thermals')}
        />
      ) : null,
      circles: circleAnalysis ? (
        <FlightCircleAnalysis
          key='circles'
          sectionKey='circles'
          analysis={circleAnalysis}
          selectedThermalIndex={this.state.selectedThermalIndex}
          onSelectThermal={this.handleThermalSelect}
          sectionProps={this.getSectionDragProps('circles')}
        />
      ) : null,
      map: mapContent ? (
        <CollapsibleSection
          key='map'
          title='Map'
          sectionKey='map'
          {...this.getSectionDragProps('map')}
        >
          {mapContent}
        </CollapsibleSection>
      ) : null,
      charts: chartsContent ? (
        <CollapsibleSection
          key='charts'
          title='Charts'
          sectionKey='charts'
          {...this.getSectionDragProps('charts')}
        >
          {chartsContent}
        </CollapsibleSection>
      ) : null
    };

    return (
      <React.Fragment>
        <div className='flight-sections'>
          {this.state.sectionOrder.map(key => sections[key] || null)}
        </div>
        {siteMap}
      </React.Fragment>
    );
  }

  render() {
    if (this.props.isReplayOnly) {
      return this.renderReplayOnly();
    }

    if (this.state.loadingError) {
      return this.renderError();
    }

    if (this.state.item === null) {
      return this.renderLoader();
    }

    const { date, flightNumDay, numOfFlightsThatDay } = this.state.item;
    const flightName = `${date} (${flightNumDay}/${numOfFlightsThatDay})`;
    const circleAnalysis = this.getCircleAnalysis();
    const selectedXcProfile = this.getSelectedXcProfile();
    const ViewComponent = this.getViewComponent();
    const viewProps = this.getViewProps(this.state.loadingError);
    const isOwnItem = this.isOwnFlight();

    return (
      <ViewComponent {...viewProps}>
        {this.renderMobileTopMenu()}
        {this.renderNavigationMenu()}

        <Section onEditClick={isOwnItem ? this.handleEditItem : undefined}>
          {this.renderBreadCrumbs(flightName)}

          <SectionTitle>
            <div className='flight-title'>
              {this.renderArrow('prev')}
              <div className='flight-title-text'>
                <div>
                  {!isOwnItem && this.state.item.pilotName &&
                    this.state.item.pilotName + ': '}
                  {Util.formatDateAndTime(this.state.item.date, this.state.item.time)}
                </div>
                <div>
                  {this.state.item.siteId && (
                    !this.props.isPublicMode &&
                    (isOwnItem ||
                      !this.state.item.site ||
                      this.state.item.site.visibility === 'public')
                  )
                    ? (
                      <Link
                        className='flight-detail-link'
                        to={`/site/${this.state.item.siteId}`}
                      >
                        {this.state.item.siteName}
                      </Link>
                    )
                    : this.state.item.siteName}
                </div>
              </div>
              {this.renderArrow('next')}
            </div>
          </SectionTitle>

          <FightMapAndCharts
            hasXcProfiles={Boolean(this.state.xcProfiles && this.state.xcProfiles.length)}
            isXcVisible={this.state.isXcVisible}
            onToggleXcVisibility={this.handleXcVisibilityToggle}
            onTrackClick={this.handleTrackPointClick}
            onPointClick={this.handleChartPointClick}
            onNoteClick={this.handleNoteMarkerClick}
            notes={this.state.item.notes}
            areNotePointsVisible={this.state.areNotePointsVisible}
            onToggleNotePointsVisibility={this.handleNotePointsVisibilityToggle}
            mediaPoints={this.getMediaPoints()}
            areMediaPointsVisible={this.state.areMediaPointsVisible}
            onMediaClick={this.handleMediaMarkerClick}
            onToggleMediaPointsVisibility={this.handleMediaPointsVisibilityToggle}
            focusPoint={this.state.focusPoint}
            igc={this.state.item.igc}
            flightTime={this.state.item.time}
            siteId={this.state.item.siteId}
            site={this.state.item.site}
            circleAnalysis={circleAnalysis}
            selectedThermalIndex={this.state.selectedThermalIndex}
            terrainProfile={this.state.item.terrainProfile}
            terrainRefinementProgress={this.state.item.terrainRefinementProgress}
            xcProfile={this.state.isXcVisible ? selectedXcProfile : null}
            towTime={this.state.item.towTime}
            renderSections={this.renderFlightSections}
          />

          {this.renderDownloadIGCButton()}
        </Section>

        {this.state.noteModal && (
          <FlightNoteModal
            key={`${this.state.item.id}:${this.state.noteModal.note
              ? `note-${this.state.noteModal.note.id}`
              : `point-${this.state.noteModal.pointIndex === null ||
                this.state.noteModal.pointIndex === undefined
                ? 'new'
                : this.state.noteModal.pointIndex}`}`}
            flightId={this.state.item.id}
            pointIndex={this.state.noteModal.pointIndex}
            igc={this.state.item.igc}
            flightTime={this.state.item.time}
            terrainProfile={this.state.item.terrainProfile}
            media={this.state.media}
            initialTitle={this.state.noteModal.note ? this.state.noteModal.note.title : ''}
            initialText={this.state.noteModal.note ? this.state.noteModal.note.text : ''}
            initialTime={this.state.noteModal.note ? this.state.noteModal.note.time : null}
            initialAttachments={this.state.noteModal.note ? this.state.noteModal.note.attachments : []}
            isEditing={Boolean(this.state.noteModal.note)}
            isReadOnly={Boolean(this.state.noteModal.isReadOnly)}
            onSave={this.handleSaveNote}
            onDelete={this.handleDeleteNote}
            onMediaAdded={this.handleMediaAdded}
            onOpenMedia={this.handleOpenMedia}
            onClose={this.handleCloseNoteModal}
          />
        )}

        {(() => {
          const viewerMedia = this.state.mediaViewerId !== null &&
            (this.state.media || []).find(media => String(media.id) === String(this.state.mediaViewerId));
          if (!viewerMedia) {
            return null;
          }
          return (
            <FlightMediaViewer
              media={viewerMedia}
              mediaList={this.state.media || []}
              linkedNotes={getNotesForMedia(this.state.item.notes, viewerMedia.id)}
              onSelectMedia={this.handleOpenMedia}
              onOpenNote={this.handleOpenMediaNote}
              onClose={this.handleCloseMediaViewer}
            />
          );
        })()}

        {this.renderMobileButtons()}

      </ViewComponent>
    );
  }
}


FlightView.defaultProps = {
  isReplayOnly: false,
  isPublicMode: false,
  isNavigationEnabled: true,
  publicItem: null
};

FlightView.propTypes = {
  match: shape({
    params: shape({
      id: string.isRequired // url args
    }).isRequired
  }).isRequired,
  isReplayOnly: bool,
  isPublicMode: bool,
  isNavigationEnabled: bool,
  publicItem: object
};
