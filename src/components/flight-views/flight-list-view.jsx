import React from 'react';
import { func, shape, string } from 'prop-types';
import Altitude from '../../utils/altitude';
import BulkEditModal from '../common/bulk-edit-modal';
import BulkEditToggleButton from '../common/bulk-edit-toggle-button';
import BulkEditToolbar from '../common/bulk-edit-toolbar';
import Button from '../common/buttons/button';
import dataService from '../../services/data-service';
import Distance from '../../utils/distance';
import EmptyList from '../common/empty-list';
import ErrorBox from '../common/notice/error-box';
import FlightModel from '../../models/flight';
import GliderModel from '../../models/glider';
import SiteModel from '../../models/site';
import FlightListColumnsMenu from './flight-list-columns-menu';
import FilterSummary from '../common/filter-summary';
import GroupModel from '../../models/group';
import Notice from '../common/notice/notice';
import ViewPresetsMenu from '../common/view-presets-menu';
import {
  buildFlightListPreset,
  getDefaultPresetName,
  getNextPresetId,
  normalizeFlightListFilterId,
  normalizeFlightListPresets,
  normalizeFlightListScope,
  resolvePresetFilters
} from '../../utils/flight-list-presets';
import { formatByteSize } from '../../utils/media';
import MetricIcon from './metric-icon';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import Table, { getFilteredRows } from '../common/table';
import Util from '../../utils/util';
import TagsValue from '../common/section/tags-value';
import TextEntriesValue from '../common/text-entries-value';
import View from '../common/view';
import uiStateService from '../../services/ui-state-service';

require('./flight-list-view.less');

// Keep the default overview to the basic logbook columns. Additional
// statistics must stay opt-in through the "Columns" menu; do not add new
// statistics to this list by default.
const DEFAULT_VISIBLE_COLUMN_KEYS = [
  'formattedDate',
  'siteName',
  'formattedAltitude',
  'formattedAirtime',
  'formattedXcDistance'
];

const COLUMN_GROUPS = [
  { key: 'base', label: 'Base' },
  { key: 'glider', label: 'Glider' },
  { key: 'thermals', label: 'Thermals' },
  { key: 'xc', label: 'XC' },
  { key: 'media', label: 'Media' },
  { key: 'notes', label: 'Notes' }
];

const formatCount = value => (value !== null && value !== undefined) ? String(value) : null;

const VISIBILITY_LABELS = {
  me: 'Me only',
  groups: 'Groups',
  public: 'Public'
};

const SCOPE_VISIBILITY_LABELS = {
  own: 'Me only',
  groups: 'Groups',
  public: 'Public'
};


function getVisibilityLabel(visibility) {
  return VISIBILITY_LABELS[visibility] || VISIBILITY_LABELS.me;
}


export default class FlightListView extends React.Component {
  constructor(props) {
    super(props);
    const saved = uiStateService.getSetting('flightListFilters', {});

    // `null` means the user never changed the columns, so use the default
    // visible set. An empty array means the user chose to show everything.
    const storedHiddenColumns = uiStateService.getSetting('flightListHiddenColumns', null);
    const hiddenColumns = Array.isArray(storedHiddenColumns) ? storedHiddenColumns : null;
    const storedColumnOrder = uiStateService.getSetting('flightListColumnOrder', []);
    const columnOrder = Array.isArray(storedColumnOrder) ? storedColumnOrder : [];
    const storedPresets = uiStateService.getSetting('flightListPresets', null);
    const presets = normalizeFlightListPresets(storedPresets);
    if (!Array.isArray(storedPresets)) {
      uiStateService.setSetting('flightListPresets', presets);
    }

    // Links from site/glider detail pages pre-filter the list.
    const search = props.location ? props.location.search : '';
    const urlParams = new URLSearchParams(search);
    const siteName = urlParams.get('siteName');
    const gliderName = urlParams.get('gliderName');
    const columnFilters = {};

    if (siteName || gliderName) {
      // A link from a site/glider detail page should show exactly that
      // subset. Ignore any other filters the pilot saved previously.
      if (siteName) {
        columnFilters.siteName = [ siteName ];
      }
      if (gliderName) {
        columnFilters.formattedGliderName = [ gliderName ];
      }
    } else {
      Object.assign(columnFilters, saved || {});
    }

    const storedActivePreset = uiStateService.getSetting('flightListActivePreset', null);
    const activePresetId = !siteName && !gliderName &&
      presets.some(preset => preset.id === storedActivePreset)
      ? storedActivePreset
      : null;
    const storedScope = normalizeFlightListScope(
      uiStateService.getSetting('flightListScope', 'own')
    );
    const initialScope = (siteName || gliderName) ? 'own' : storedScope;
    const storedGroupId = normalizeFlightListFilterId(
      uiStateService.getSetting('flightListGroupId', null)
    );
    const groupsOutput = GroupModel.getListOutput();
    const groups = groupsOutput && !groupsOutput.error ? groupsOutput.groups : [];

    this.state = {
      items: null,
      loadingError: null,
      columnFilters,
      hiddenColumns,
      columnOrder,
      presets,
      activePresetId,
      scope: initialScope,
      groupId: storedGroupId,
      groups,
      sharedFlightsByScope: { groups: null, public: null },
      sharedLoadingByScope: { groups: false, public: false },
      sharedErrorsByScope: { groups: null, public: null },
      bulkMode: false,
      selectedIds: [],
      bulkAction: null
    };

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleColumnFilterChange = this.handleColumnFilterChange.bind(this);
    this.handleHiddenColumnsChange = this.handleHiddenColumnsChange.bind(this);
    this.handleColumnOrderChange = this.handleColumnOrderChange.bind(this);
    this.handlePresetApply = this.handlePresetApply.bind(this);
    this.handlePresetSave = this.handlePresetSave.bind(this);
    this.handlePresetUpdate = this.handlePresetUpdate.bind(this);
    this.handlePresetDelete = this.handlePresetDelete.bind(this);
    this.handleRowClick = this.handleRowClick.bind(this);
    this.handleScopeChange = this.handleScopeChange.bind(this);
    this.handleSharedGroupChange = this.handleSharedGroupChange.bind(this);
    this.handleToggleBulkMode = this.handleToggleBulkMode.bind(this);
    this.handleBulkSelectionChange = this.handleBulkSelectionChange.bind(this);
    this.handleBulkSelectAll = this.handleBulkSelectAll.bind(this);
    this.handleBulkClearSelection = this.handleBulkClearSelection.bind(this);
    this.handleBulkEdit = this.handleBulkEdit.bind(this);
    this.handleBulkDelete = this.handleBulkDelete.bind(this);
    this.handleBulkActionClose = this.handleBulkActionClose.bind(this);
    this.handleBulkCompleted = this.handleBulkCompleted.bind(this);
    this.loadGroups = this.loadGroups.bind(this);
    this.loadSharedFlights = this.loadSharedFlights.bind(this);

    this.columnsCache = null;
    this.rowsCache = null;
    this.orderedColumnsCache = null;
    this.sharedMappedCache = null;
    this.sharedRequestPromises = {};
    this.groupsRequested = false;
  }

  componentDidMount() {
    this.loadGroups();
    if (this.state.scope !== 'own') {
      this.loadSharedFlights(this.state.scope);
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.location && this.props.location &&
      prevProps.location.search !== this.props.location.search
    ) {
      this.applyLocationFilters();
    }
  }

  handleColumnFilterChange(columnKey, filterValue) {
    this.removeLocationFilterFromUrl(columnKey);

    const nextGroupId = columnKey === 'groups'
      ? this.getGroupIdFromFilter(filterValue)
      : undefined;

    this.setState(prev => {
      const columnFilters = Object.assign({}, prev.columnFilters, { [columnKey]: filterValue });
      const updates = { columnFilters, activePresetId: null };
      uiStateService.setSetting('flightListFilters', columnFilters);
      uiStateService.setSetting('flightListActivePreset', null);

      if (columnKey === 'groups') {
        updates.groupId = nextGroupId;
        uiStateService.setSetting('flightListGroupId', nextGroupId);
      }
      return updates;
    });
  }

  handleScopeChange(scope) {
    const nextScope = normalizeFlightListScope(scope);
    const isActive = this.isScopeShortcutActive(nextScope);

    if (isActive) {
      uiStateService.setSetting('flightListScope', 'own');
      uiStateService.setSetting('flightListGroupId', null);
      uiStateService.setSetting('flightListActivePreset', null);
      this.setState(prev => {
        const columnFilters = Object.assign({}, prev.columnFilters, {
          visibility: 'All',
          groups: 'All'
        });
        uiStateService.setSetting('flightListFilters', columnFilters);
        return {
          scope: 'own',
          groupId: null,
          columnFilters,
          activePresetId: null
        };
      });
      return;
    }

    const filterUpdates = this.getScopeFilterUpdates(nextScope);

    uiStateService.setSetting('flightListScope', nextScope);
    uiStateService.setSetting('flightListActivePreset', null);
    this.setState(prev => {
      const columnFilters = Object.assign({}, prev.columnFilters, filterUpdates);
      uiStateService.setSetting('flightListFilters', columnFilters);
      const updates = {
        scope: nextScope,
        columnFilters,
        activePresetId: null
      };
      if (nextScope !== 'own') {
        updates.bulkMode = false;
        updates.selectedIds = [];
        updates.bulkAction = null;
      }
      return updates;
    });
    if (nextScope !== 'own') {
      this.loadSharedFlights(nextScope);
      if (nextScope === 'groups') {
        this.loadGroups();
      }
    }
  }

  handleSharedGroupChange(event) {
    const requestedGroupId = normalizeFlightListFilterId(event.target.value);
    const group = (this.state.groups || [])
      .find(item => Number(item.id) === Number(requestedGroupId));
    const currentGroupsFilter = this.state.columnFilters.groups;
    const isSameGroup = Boolean(group) &&
      requestedGroupId !== null &&
      Number(requestedGroupId) === Number(this.state.groupId) &&
      Array.isArray(currentGroupsFilter) &&
      currentGroupsFilter.length === 1 &&
      String(currentGroupsFilter[0]).toLowerCase() === String(group.name).toLowerCase();
    const groupId = isSameGroup ? null : requestedGroupId;
    const groupsFilter = isSameGroup || !group ? 'All' : [ group.name ];
    uiStateService.setSetting('flightListGroupId', groupId);
    uiStateService.setSetting('flightListActivePreset', null);
    this.setState(prev => {
      const columnFilters = Object.assign({}, prev.columnFilters, {
        visibility: [ SCOPE_VISIBILITY_LABELS.groups ],
        groups: groupsFilter
      });
      uiStateService.setSetting('flightListFilters', columnFilters);
      return { groupId, columnFilters, activePresetId: null };
    });
  }

  handleHiddenColumnsChange(hiddenColumns) {
    uiStateService.setSetting('flightListHiddenColumns', hiddenColumns);
    uiStateService.setSetting('flightListActivePreset', null);
    this.setState({ hiddenColumns, activePresetId: null });
  }

  handleColumnOrderChange(columnOrder) {
    uiStateService.setSetting('flightListColumnOrder', columnOrder);
    uiStateService.setSetting('flightListActivePreset', null);
    this.setState({ columnOrder, activePresetId: null });
  }

  handlePresetApply(presetId) {
    const preset = (this.state.presets || []).find(item => item.id === presetId);
    if (!preset) {
      return;
    }

    const columnFilters = resolvePresetFilters(preset.columnFilters, this.getCurrentPilotName());
    const hiddenColumns = Array.isArray(preset.hiddenColumns) ? preset.hiddenColumns.slice() : null;
    const columnOrder = Array.isArray(preset.columnOrder) ? preset.columnOrder.slice() : [];
    const scope = normalizeFlightListScope(preset.scope);
    const groupId = normalizeFlightListFilterId(preset.groupId);
    if (groupId !== null && columnFilters.groups === undefined) {
      const group = (this.state.groups || [])
        .find(item => Number(item.id) === groupId);
      if (group) {
        columnFilters.groups = [ group.name ];
      }
    }

    this.clearLocationFiltersFromUrl();
    uiStateService.setSetting('flightListFilters', columnFilters);
    uiStateService.setSetting('flightListHiddenColumns', hiddenColumns);
    uiStateService.setSetting('flightListColumnOrder', columnOrder);
    uiStateService.setSetting('flightListScope', scope);
    uiStateService.setSetting('flightListGroupId', groupId);
    uiStateService.setSetting('flightListActivePreset', preset.id);
    this.setState({
      columnFilters,
      hiddenColumns,
      columnOrder,
      scope,
      groupId,
      activePresetId: preset.id,
      bulkMode: scope === 'own' ? this.state.bulkMode : false,
      selectedIds: scope === 'own' ? this.state.selectedIds : [],
      bulkAction: scope === 'own' ? this.state.bulkAction : null
    });
    if (scope !== 'own') {
      this.loadSharedFlights(scope);
      if (scope === 'groups') {
        this.loadGroups();
      }
    }
  }

  handlePresetSave(name) {
    this.setState(prev => {
      const trimmedName = typeof name === 'string' ? name.trim() : '';
      const preset = buildFlightListPreset({
        id: getNextPresetId(prev.presets),
        name: trimmedName || getDefaultPresetName(prev.presets),
        scope: prev.scope,
        groupId: prev.groupId,
        hiddenColumns: prev.hiddenColumns,
        columnOrder: prev.columnOrder,
        columnFilters: prev.columnFilters
      });
      const presets = prev.presets.concat([ preset ]);
      uiStateService.setSetting('flightListPresets', presets);
      uiStateService.setSetting('flightListActivePreset', preset.id);
      return { presets, activePresetId: preset.id };
    });
  }

  handlePresetUpdate(presetId) {
    this.setState(prev => {
      const existing = prev.presets.find(preset => preset.id === presetId);
      if (!existing) {
        return {};
      }
      const updated = buildFlightListPreset({
        id: existing.id,
        name: existing.name,
        scope: prev.scope,
        groupId: prev.groupId,
        hiddenColumns: prev.hiddenColumns,
        columnOrder: prev.columnOrder,
        columnFilters: prev.columnFilters
      });
      const presets = prev.presets.map(preset => preset.id === presetId ? updated : preset);
      uiStateService.setSetting('flightListPresets', presets);
      uiStateService.setSetting('flightListActivePreset', presetId);
      return { presets, activePresetId: presetId };
    });
  }

  handlePresetDelete(presetId) {
    this.setState(prev => {
      const presets = prev.presets.filter(preset => preset.id !== presetId);
      const activePresetId = prev.activePresetId === presetId ? null : prev.activePresetId;
      uiStateService.setSetting('flightListPresets', presets);
      if (activePresetId !== prev.activePresetId) {
        uiStateService.setSetting('flightListActivePreset', activePresetId);
      }
      return { presets, activePresetId };
    });
  }

  /**
   * Once store data was modified or on initial rendering,
   * requests for presentational data form the Model and updates component's state
   */
  handleStoreModified() {
    const storeContent = FlightModel.getListOutputCached();

    if (storeContent && storeContent.error) {
      this.setState({ loadingError: storeContent.error });
    } else {
      this.setState({
        items: storeContent,
        loadingError: null
      });
    }
  }

  handleAddItem() {
    navigationService.goToNewItemView(FlightModel.keys.single);
  }

  handleRowClick(itemId, orderedIds) {
    if (Array.isArray(orderedIds)) {
      try {
        localStorage.setItem('koifly-last-flight-list', JSON.stringify(orderedIds));
      } catch (e) { /* ignore */ }
    }
    navigationService.goToItemView(FlightModel.keys.single, itemId);
  }

  handleToggleBulkMode() {
    if (this.state.bulkMode) {
      this.setState({ bulkMode: false, selectedIds: [], bulkAction: null });
      return;
    }
    if (!this.canBulkEdit()) {
      return;
    }
    this.setState({ bulkMode: true, selectedIds: [], bulkAction: null });
  }

  handleBulkSelectionChange(selectedIds) {
    this.setState({ selectedIds });
  }

  handleBulkSelectAll() {
    const columns = this.getColumns();
    const rows = getFilteredRows(this.getRows(), columns, this.state.columnFilters);
    this.setState({ selectedIds: rows.map(row => row.id) });
  }

  handleBulkClearSelection() {
    this.setState({ selectedIds: [] });
  }

  handleBulkEdit() {
    if (this.state.selectedIds.length) {
      this.setState({ bulkAction: 'edit' });
    }
  }

  handleBulkDelete() {
    if (this.state.selectedIds.length) {
      this.setState({ bulkAction: 'delete' });
    }
  }

  handleBulkActionClose() {
    this.setState({ bulkAction: null });
  }

  handleBulkCompleted() {
    this.setState({ bulkMode: false, selectedIds: [], bulkAction: null });
  }

  canBulkEdit() {
    return this.state.scope === 'own';
  }

  isScopeShortcutActive(scope) {
    if (this.state.scope !== scope) {
      return false;
    }
    const current = this.state.columnFilters.visibility;
    return Array.isArray(current) &&
      current.length === 1 &&
      String(current[0]) === SCOPE_VISIBILITY_LABELS[scope];
  }

  getGroupIdFromFilter(filterValue) {
    if (!Array.isArray(filterValue) || filterValue.length !== 1) {
      return null;
    }
    const name = String(filterValue[0]).toLowerCase();
    const group = (this.state.groups || [])
      .find(item => String(item.name).toLowerCase() === name);
    return group ? Number(group.id) : null;
  }

  getScopeFilterUpdates(scope) {
    const updates = {
      visibility: [ SCOPE_VISIBILITY_LABELS[scope] || SCOPE_VISIBILITY_LABELS.own ],
      groups: 'All'
    };
    if (scope === 'groups' && this.state.groupId !== null) {
      const group = (this.state.groups || [])
        .find(item => Number(item.id) === Number(this.state.groupId));
      if (group) {
        updates.groups = [ group.name ];
      }
    }
    return updates;
  }

  loadGroups() {
    if (this.groupsRequested) {
      return Promise.resolve();
    }
    this.groupsRequested = true;
    return GroupModel.loadList()
      .then(response => {
        const groups = (response && response.groups) || [];
        this.setState(prev => {
          const updates = { groups };
          if (prev.scope === 'groups' && prev.groupId !== null &&
            (!prev.columnFilters.groups || prev.columnFilters.groups === 'All')
          ) {
            const group = groups
              .find(item => Number(item.id) === Number(prev.groupId));
            if (group) {
              const columnFilters = Object.assign({}, prev.columnFilters, {
                visibility: [ SCOPE_VISIBILITY_LABELS.groups ],
                groups: [ group.name ]
              });
              uiStateService.setSetting('flightListFilters', columnFilters);
              updates.columnFilters = columnFilters;
            }
          }
          return updates;
        });
      })
      .catch(() => {
        this.groupsRequested = false;
      });
  }

  loadSharedFlights(scope, force = false) {
    const normalizedScope = normalizeFlightListScope(scope);
    if (normalizedScope === 'own') {
      return Promise.resolve();
    }
    if (!force &&
      this.state.sharedFlightsByScope[normalizedScope] !== null &&
      !this.state.sharedErrorsByScope[normalizedScope]
    ) {
      return Promise.resolve();
    }
    if (this.sharedRequestPromises[normalizedScope]) {
      return this.sharedRequestPromises[normalizedScope];
    }

    this.setState(prev => ({
      sharedLoadingByScope: Object.assign({}, prev.sharedLoadingByScope, {
        [normalizedScope]: true
      }),
      sharedErrorsByScope: Object.assign({}, prev.sharedErrorsByScope, {
        [normalizedScope]: null
      })
    }));

    const promise = dataService.fetchSharedFlights({ scope: normalizedScope })
      .then(response => {
        if (response && response.error) {
          throw response.error;
        }
        this.sharedRequestPromises[normalizedScope] = null;
        this.setState(prev => ({
          sharedFlightsByScope: Object.assign({}, prev.sharedFlightsByScope, {
            [normalizedScope]: (response && response.flights) || []
          }),
          sharedLoadingByScope: Object.assign({}, prev.sharedLoadingByScope, {
            [normalizedScope]: false
          }),
          sharedErrorsByScope: Object.assign({}, prev.sharedErrorsByScope, {
            [normalizedScope]: null
          })
        }));
        return response;
      })
      .catch(error => {
        this.sharedRequestPromises[normalizedScope] = null;
        this.setState(prev => ({
          sharedLoadingByScope: Object.assign({}, prev.sharedLoadingByScope, {
            [normalizedScope]: false
          }),
          sharedErrorsByScope: Object.assign({}, prev.sharedErrorsByScope, {
            [normalizedScope]: error
          })
        }));
      });

    this.sharedRequestPromises[normalizedScope] = promise;
    return promise;
  }

  getCurrentPilotName() {
    return dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);
  }

  clearLocationFiltersFromUrl() {
    if (!this.props.location || !this.props.history) {
      return;
    }

    const urlParams = new URLSearchParams(this.props.location.search || '');
    let changed = false;
    ['siteName', 'gliderName'].forEach(param => {
      if (urlParams.has(param)) {
        urlParams.delete(param);
        changed = true;
      }
    });

    if (!changed) {
      return;
    }

    const search = urlParams.toString();
    this.props.history.replace({
      pathname: this.props.location.pathname,
      search: search ? `?${search}` : ''
    });
  }

  applyLocationFilters() {
    const urlParams = new URLSearchParams(this.props.location.search);
    const siteName = urlParams.get('siteName');
    const gliderName = urlParams.get('gliderName');

    if (!siteName && !gliderName) {
      return;
    }

    this.setState(() => {
      const columnFilters = {};

      if (siteName) {
        columnFilters.siteName = [ siteName ];
      }
      if (gliderName) {
        columnFilters.formattedGliderName = [ gliderName ];
      }

      uiStateService.setSetting('flightListActivePreset', null);
      return { columnFilters, activePresetId: null };
    });
  }

  removeLocationFilterFromUrl(columnKey) {
    if (!this.props.location || !this.props.history) {
      return;
    }

    let param = null;
    if (columnKey === 'siteName') {
      param = 'siteName';
    } else if (columnKey === 'formattedGliderName') {
      param = 'gliderName';
    }

    if (!param) {
      return;
    }

    const urlParams = new URLSearchParams(this.props.location.search);
    if (!urlParams.has(param)) {
      return;
    }

    urlParams.delete(param);
    const search = urlParams.toString();
    this.props.history.replace({
      pathname: this.props.location.pathname,
      search: search ? `?${search}` : ''
    });
  }

  getTextFilterValue(columnKey) {
    const value = (this.state.columnFilters || {})[columnKey];
    return typeof value === 'string' && value !== 'All' ? value : '';
  }

  getColumns() {
    if (this.columnsCache) {
      return this.columnsCache;
    }

    const columns = [
      {
        key: 'formattedDate',
        label: 'Date',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'dateNum',
        secondarySortingKey: 'time',
        filter: { type: 'range', format: 'date' },
        icon: <MetricIcon name='date' size='small'/>
      },
      {
        key: 'siteName',
        label: 'Site',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'select' },
        icon: <MetricIcon name='site' size='small'/>
      },
      {
        key: 'pilotName',
        label: 'Pilot',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'select' },
        icon: <MetricIcon name='pilot' size='small'/>
      },
      {
        key: 'visibility',
        label: 'Visibility',
        group: 'base',
        defaultSortingDirection: true,
        sortingKey: 'visibilityLabel',
        filter: { type: 'select', dataKey: 'visibilityLabel' },
        renderCell: row => Util.formatText(row.visibilityLabel)
      },
      {
        key: 'groups',
        label: 'Groups',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'tags', dataKey: 'groupNames' },
        renderCell: row => Util.formatText(row.groups)
      },
      {
        key: 'formattedGliderName',
        label: 'Glider',
        group: 'glider',
        defaultSortingDirection: true,
        sortingKey: 'gliderName',
        filter: { type: 'select' },
        icon: <MetricIcon name='glider' size='small'/>
      },
      {
        key: 'formattedAirtime',
        label: 'Airtime',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'airtime',
        filter: { type: 'range' },
        icon: <MetricIcon name='airtime' size='small'/>
      },
      {
        key: 'formattedAltitude',
        label: 'Altitude',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'altitude',
        filter: { type: 'range' },
        icon: <MetricIcon name='maxAltitude' size='small'/>
      },
      {
        key: 'formattedAltitudeAboveGround',
        label: 'Altitude above ground',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'altitudeAboveGround',
        filter: { type: 'range' },
        icon: <MetricIcon name='maxAltitude' size='small'/>
      },
      {
        key: 'formattedAltitudeAboveLaunch',
        label: 'Altitude above launch',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'altitudeAboveLaunch',
        filter: { type: 'range' },
        icon: <MetricIcon name='aboveLaunch' size='small'/>
      },
      {
        key: 'formattedAltitudeGain',
        label: 'Altitude gain',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'altitudeGain',
        filter: { type: 'range' },
        icon: <MetricIcon name='altitudeGain' size='small'/>
      },
      {
        key: 'formattedTowClimb',
        label: 'Tow climb',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'towClimb',
        filter: { type: 'range' },
        icon: <MetricIcon name='towClimb' size='small'/>
      },
      {
        key: 'formattedTowTime',
        label: 'Tow time',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'towTime',
        filter: { type: 'range' },
        icon: <MetricIcon name='towTime' size='small'/>
      },
      {
        key: 'formattedXcDistance',
        label: 'XC distance',
        group: 'xc',
        defaultSortingDirection: false,
        sortingKey: 'xcDistance',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcDistance' size='small'/>
      },
      {
        key: 'tags',
        label: 'Tags',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'tags' },
        renderCell: row => <TagsValue tags={row.tags}/>
      },
      {
        key: 'xcCategory',
        label: 'XC category',
        group: 'xc',
        defaultSortingDirection: true,
        filter: { type: 'select' },
        icon: <MetricIcon name='xcCategory' size='small'/>
      },
      {
        key: 'formattedXcScoreXcontest',
        label: 'XContest score',
        group: 'xc',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreXcontest',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedXcScoreDhvxc',
        label: 'DHV-XC score',
        group: 'xc',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreDhvxc',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedXcScoreOlcphg',
        label: 'OLC-PHG score',
        group: 'xc',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreOlcphg',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedXcScoreFfvl',
        label: 'FFVL score',
        group: 'xc',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreFfvl',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedGroundDistance',
        label: 'Ground distance',
        group: 'xc',
        defaultSortingDirection: false,
        sortingKey: 'groundDistance',
        filter: { type: 'range' },
        icon: <MetricIcon name='groundDistance' size='small'/>
      },
      {
        key: 'formattedAverageGroundSpeed',
        label: 'Avg ground speed',
        group: 'xc',
        defaultSortingDirection: false,
        sortingKey: 'averageGroundSpeed',
        filter: { type: 'range' },
        icon: <MetricIcon name='groundSpeed' size='small'/>
      },
      {
        key: 'formattedCircleCount',
        label: 'Circles',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'circleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='totalCircles' size='small'/>
      },
      {
        key: 'formattedLeftCircleCount',
        label: 'Left circles',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'leftCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='leftRightCircles' size='small'/>
      },
      {
        key: 'formattedRightCircleCount',
        label: 'Right circles',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'rightCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='leftRightCircles' size='small'/>
      },
      {
        key: 'formattedFlatCircleCount',
        label: 'Flat circles',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'flatCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='flatCircle' tone='flat' size='small'/>
      },
      {
        key: 'formattedThermalCircleCount',
        label: 'Thermal circles',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'thermalCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='thermalCircle' tone='thermal' size='small'/>
      },
      {
        key: 'formattedDownCircleCount',
        label: 'Down circles',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'downCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='downCircle' tone='down' size='small'/>
      },
      {
        key: 'formattedSpiralCircleCount',
        label: 'Spiral circles',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'spiralCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='spiralCircle' tone='spiral' size='small'/>
      },
      {
        key: 'formattedThermalEventCount',
        label: 'Thermals',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'thermalEventCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='thermalEvents' tone='thermal' size='small'/>
      },
      {
        key: 'formattedThermalGainAvg',
        label: 'Avg thermal gain',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'thermalGainAvg',
        filter: { type: 'range' },
        icon: <MetricIcon name='avgThermalGain' tone='thermal' size='small'/>
      },
      {
        key: 'formattedThermalGainMax',
        label: 'Max thermal gain',
        group: 'thermals',
        defaultSortingDirection: false,
        sortingKey: 'thermalGainMax',
        filter: { type: 'range' },
        icon: <MetricIcon name='maxThermalGain' tone='thermal' size='small'/>
      },
      {
        key: 'formattedMediaCount',
        label: 'Media count',
        group: 'media',
        defaultSortingDirection: false,
        sortingKey: 'mediaCount',
        filter: { type: 'range' }
      },
      {
        key: 'formattedMediaSize',
        label: 'Media size',
        group: 'media',
        defaultSortingDirection: false,
        sortingKey: 'mediaSize',
        filter: { type: 'range' }
      },
      {
        key: 'mediaCaptions',
        label: 'Media captions',
        group: 'media',
        defaultSortingDirection: true,
        filter: { type: 'text' },
        renderCell: row => (
          <TextEntriesValue
            entries={row.mediaCaptionsList}
            filterValue={this.getTextFilterValue('mediaCaptions')}
          />
        )
      },
      {
        key: 'formattedNoteCount',
        label: 'Notes count',
        group: 'notes',
        defaultSortingDirection: false,
        sortingKey: 'noteCount',
        filter: { type: 'range' }
      },
      {
        key: 'noteTitles',
        label: 'Note titles',
        group: 'notes',
        defaultSortingDirection: true,
        filter: { type: 'text' },
        renderCell: row => (
          <TextEntriesValue
            entries={row.noteTitlesList}
            filterValue={this.getTextFilterValue('noteTitles')}
          />
        )
      },
      {
        key: 'notesText',
        label: 'Full notes',
        group: 'notes',
        defaultSortingDirection: true,
        filter: { type: 'text' },
        renderCell: row => (
          <TextEntriesValue
            entries={row.noteTextsList}
            filterValue={this.getTextFilterValue('notesText')}
          />
        )
      }
    ];

    this.columnsCache = columns;
    return columns;
  }

  getHiddenColumns() {
    if (this.state.hiddenColumns !== null) {
      return this.state.hiddenColumns;
    }

    return this.getColumns()
      .map(column => column.key)
      .filter(key => DEFAULT_VISIBLE_COLUMN_KEYS.indexOf(key) === -1);
  }

  getOrderedColumns() {
    const columns = this.getColumns();
    const columnOrder = this.state.columnOrder || [];
    if (this.orderedColumnsCache &&
      this.orderedColumnsCache.columns === columns &&
      this.orderedColumnsCache.columnOrder === columnOrder
    ) {
      return this.orderedColumnsCache.result;
    }
    const columnsByKey = {};
    columns.forEach(column => {
      columnsByKey[column.key] = column;
    });

    const orderedColumns = [];
    columnOrder.forEach(key => {
      if (columnsByKey[key]) {
        orderedColumns.push(columnsByKey[key]);
        delete columnsByKey[key];
      }
    });

    // Append columns that are missing from a saved order (e.g. after adding
    // a new statistic column) so they still show up.
    columns.forEach(column => {
      if (columnsByKey[column.key]) {
        orderedColumns.push(column);
      }
    });

    this.orderedColumnsCache = { columns, columnOrder, result: orderedColumns };
    return orderedColumns;
  }

  getDisplayItems() {
    const scope = this.state.scope;
    if (scope === 'own') {
      return this.state.items;
    }

    const rawFlights = this.state.sharedFlightsByScope[scope];
    if (rawFlights === null || rawFlights === undefined) {
      return null;
    }

    const cache = this.sharedMappedCache;
    if (cache && cache.raw === rawFlights && cache.scope === scope) {
      return cache.output;
    }

    const output = FlightModel.getSharedListOutput(rawFlights);
    this.sharedMappedCache = {
      raw: rawFlights,
      scope,
      output
    };
    return output;
  }

  getGroupNames(groupIds) {
    const groupsById = {};
    (this.state.groups || []).forEach(group => {
      groupsById[String(group.id)] = group.name;
    });
    return (groupIds || [])
      .map(groupId => groupsById[String(groupId)] || `Group ${groupId}`);
  }

  getRows() {
    const items = this.getDisplayItems() || [];
    const groups = this.state.groups || [];
    if (this.rowsCache && this.rowsCache.items === items &&
      this.rowsCache.groups === groups
    ) {
      return this.rowsCache.rows;
    }

    const rows = items.map(flight => {
      const groupNames = this.getGroupNames(flight.groupIds);
      return Object.assign({}, flight, {
        visibilityLabel: getVisibilityLabel(flight.visibility),
        groupNames,
        groups: groupNames.join(', '),
        dateNum: Number(flight.date.replace(/-/g, '')),
        formattedDate: Util.formatDateAndTime(flight.date, flight.time),
        formattedGliderName: Util.formatText(flight.gliderName),
        formattedAltitude: Altitude.formatAltitudeShort(flight.altitude),
        formattedAirtime: Util.formatTime(flight.airtime),
        formattedAltitudeAboveLaunch: Altitude.formatAltitudeAboveLaunch(flight.altitudeAboveLaunch),
        formattedAltitudeAboveGround: Altitude.formatAltitudeShort(flight.altitudeAboveGround),
        formattedAltitudeGain: Altitude.formatAltitudeShort(flight.altitudeGain),
        formattedTowClimb: Altitude.formatAltitudeShort(flight.towClimb),
        formattedTowTime: Util.formatDuration(flight.towTime),
        formattedXcDistance: Distance.formatDistance(flight.xcDistance),
        formattedXcScoreXcontest: formatCount(flight.xcScoreXcontest),
        formattedXcScoreDhvxc: formatCount(flight.xcScoreDhvxc),
        formattedXcScoreOlcphg: formatCount(flight.xcScoreOlcphg),
        formattedXcScoreFfvl: formatCount(flight.xcScoreFfvl),
        formattedGroundDistance: Distance.formatDistance(flight.groundDistance),
        formattedAverageGroundSpeed: Distance.formatSpeed(flight.averageGroundSpeed),
        formattedCircleCount: formatCount(flight.circleCount),
        formattedLeftCircleCount: formatCount(flight.leftCircleCount),
        formattedRightCircleCount: formatCount(flight.rightCircleCount),
        formattedFlatCircleCount: formatCount(flight.flatCircleCount),
        formattedThermalCircleCount: formatCount(flight.thermalCircleCount),
        formattedDownCircleCount: formatCount(flight.downCircleCount),
        formattedSpiralCircleCount: formatCount(flight.spiralCircleCount),
        formattedThermalEventCount: formatCount(flight.thermalEventCount),
        formattedThermalGainAvg: Altitude.formatAltitudeShort(flight.thermalGainAvg),
        formattedThermalGainMax: Altitude.formatAltitudeShort(flight.thermalGainMax),
        formattedMediaCount: formatCount(flight.mediaCount),
        formattedMediaSize: flight.mediaSize !== null && flight.mediaSize !== undefined
          ? formatByteSize(flight.mediaSize)
          : null,
        mediaCaptions: flight.mediaCaptions || '',
        mediaCaptionsList: flight.mediaCaptionsList || [],
        formattedNoteCount: formatCount(flight.noteCount),
        noteTitles: flight.noteTitles || '',
        noteTitlesList: flight.noteTitlesList || [],
        notesText: flight.notesText || '',
        noteTextsList: flight.noteTextsList || []
      });
    });
    this.rowsCache = { items, groups, rows };
    return rows;
  }

  renderLoader() {
    if (this.state.scope === 'own') {
      return this.state.items === null ? <SectionLoader/> : null;
    }
    const scope = this.state.scope;
    const loading = this.state.sharedLoadingByScope[scope];
    const loaded = this.state.sharedFlightsByScope[scope] !== null;
    return loading && !loaded ? <SectionLoader/> : null;
  }

  renderEmptyList() {
    const scope = this.state.scope;
    if (scope === 'own') {
      if (this.state.items && this.state.items.length === 0) {
        return <EmptyList ofWhichItems={FlightModel.keys.plural} onAdding={this.handleAddItem}/>;
      }
      return null;
    }

    const rawFlights = this.state.sharedFlightsByScope[scope];
    if (rawFlights && rawFlights.length === 0 &&
      !this.state.sharedLoadingByScope[scope] &&
      !this.state.sharedErrorsByScope[scope]
    ) {
      return (
        <EmptyList
          ofWhichItems={scope === 'groups' ? 'group flights' : 'public flights'}
        />
      );
    }
    return null;
  }

  renderScopeControls() {
    const scope = this.state.scope;
    const tabs = [
      { value: 'own', text: 'Own' },
      { value: 'groups', text: 'Groups' },
      { value: 'public', text: 'Public' }
    ];
    const groups = this.state.groups || [];

    return (
      <React.Fragment>
        <div className='flight-scope-tabs' role='tablist' aria-label='Flight scope'>
          {tabs.map(tab => {
            const isActive = this.isScopeShortcutActive(tab.value);
            return (
              <button
                key={tab.value}
                type='button'
                role='tab'
                aria-selected={isActive}
                className={'flight-scope-tab' + (isActive ? ' x-active' : '')}
                onClick={() => this.handleScopeChange(tab.value)}
              >
                {tab.text}
              </button>
            );
          })}
        </div>

        <div className='flight-scope-filters'>
          {scope === 'groups' && (
            <label className='flight-scope-filter'>
              <span>Group:</span>
              <select
                className='flight-scope-select'
                aria-label='Filter by group'
                value={this.state.groupId === null ? '' : String(this.state.groupId)}
                onChange={this.handleSharedGroupChange}
              >
                <option value=''>All my groups</option>
                {groups.map(group => (
                  <option key={group.id} value={String(group.id)}>{group.name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </React.Fragment>
    );
  }

  renderScopeBar() {
    return (
      <div className='flight-scope-bar'>
        {this.renderScopeControls()}
      </div>
    );
  }

  renderSharedError() {
    const scope = this.state.scope;
    if (scope === 'own') {
      return null;
    }
    const error = this.state.sharedErrorsByScope[scope];
    if (!error) {
      return null;
    }
    return (
      <Notice
        type='error'
        text={error.message || 'Could not load shared flights'}
        isPadded={false}
        isScrollToTopEnabled={false}
        buttonText='Try again'
        onClick={() => this.loadSharedFlights(scope, true)}
      />
    );
  }

  renderMobileTopMenu() {
    return (
      <MobileTopMenu
        header='Flights'
        rightButtonCaption='Add'
        onRightClick={this.handleAddItem}
      />
    );
  }

  renderNavigationMenu() {
    return <NavigationMenu currentView={FlightModel.getModelKey()}/>;
  }

  renderAddItemButton() {
    return <Button caption='Add Flight' onClick={this.handleAddItem}/>;
  }

  renderBulkToggleButton() {
    return (
      <BulkEditToggleButton
        isActive={this.state.bulkMode}
        isEnabled={this.canBulkEdit() || this.state.bulkMode}
        onClick={this.handleToggleBulkMode}
      />
    );
  }

  renderBulkToolbar() {
    if (!this.state.bulkMode) {
      return null;
    }
    return (
      <BulkEditToolbar
        selectedCount={this.state.selectedIds.length}
        onSelectAll={this.handleBulkSelectAll}
        onClearSelection={this.handleBulkClearSelection}
        onEdit={this.handleBulkEdit}
        onDelete={this.handleBulkDelete}
      />
    );
  }

  renderBulkModal() {
    if (!this.state.bulkAction) {
      return null;
    }
    const selectedRows = this.getRows()
      .filter(row => this.state.selectedIds.indexOf(row.id) !== -1);
    return (
      <BulkEditModal
        dataType='flight'
        mode={this.state.bulkAction}
        selectedRows={selectedRows}
        siteOptions={SiteModel.getSiteValueTextList()}
        gliderOptions={GliderModel.getGliderValueTextList()}
        groups={this.state.groups}
        onClose={this.handleBulkActionClose}
        onCompleted={this.handleBulkCompleted}
      />
    );
  }

  renderError() {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu header='Flights'/>
        {this.renderNavigationMenu()}
        <ErrorBox error={this.state.loadingError} onTryAgain={this.handleStoreModified}/>
      </View>
    );
  }

  renderFlightCounter() {
    const rows = this.getRows();
    const columns = this.getColumns();
    const shown = getFilteredRows(rows, columns, this.state.columnFilters).length;
    const active = shown !== rows.length;
    return (
      <span className='flight-count'>
        {active
          ? [
            <span key='shown' className='flight-count-shown'>{shown}</span>,
            <span key='of' className='flight-count-of'> of </span>
          ]
          : null}
        <span className='flight-count-total'>{rows.length}</span>
        <span className='flight-count-label'> flights</span>
      </span>
    );
  }

  renderPresetsMenu() {
    return (
      <ViewPresetsMenu
        presets={this.state.presets}
        activePresetId={this.state.activePresetId}
        onApply={this.handlePresetApply}
        onSave={this.handlePresetSave}
        onUpdate={this.handlePresetUpdate}
        onDelete={this.handlePresetDelete}
      />
    );
  }

  renderColumnsMenu() {
    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <FlightListColumnsMenu
        columns={this.getOrderedColumns()}
        groups={COLUMN_GROUPS}
        hiddenColumns={this.getHiddenColumns()}
        columnFilters={this.state.columnFilters}
        rows={this.getRows()}
        currentPilotName={currentPilotName}
        onChange={this.handleHiddenColumnsChange}
        onReorder={this.handleColumnOrderChange}
        onFilterChange={this.handleColumnFilterChange}
      />
    );
  }

  renderFilterSummary() {
    const displayItems = this.getDisplayItems();
    if (!displayItems || displayItems.length === 0) {
      return null;
    }

    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <FilterSummary
        columns={this.getOrderedColumns()}
        columnFilters={this.state.columnFilters}
        rows={this.getRows()}
        currentPilotName={currentPilotName}
        onChange={this.handleColumnFilterChange}
        uiStateKey='flightListFilterCollapsed'
      />
    );
  }

  renderTable() {
    const columns = this.getOrderedColumns();
    const rows = this.getRows();
    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <div className='flight-list-table list-table'>
        <Table
          columns={columns}
          rows={rows}
          hiddenColumns={this.getHiddenColumns()}
          columnFilters={this.state.columnFilters}
          onColumnFilterChange={this.handleColumnFilterChange}
          currentPilotName={currentPilotName}
          initialSortingField='date'
          uiStateKey='flightListSorting'
          onRowClick={this.handleRowClick}
          isBulkMode={this.state.bulkMode}
          selectedIds={this.state.selectedIds}
          onSelectionChange={this.handleBulkSelectionChange}
        />
      </div>
    );
  }

  render() {
    if (this.state.loadingError) {
      return this.renderError();
    }

    let content = this.renderEmptyList();
    if (!content) {
      content = this.renderTable();
    }

    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        {this.renderMobileTopMenu()}
        {this.renderNavigationMenu()}

        <Section>
          <div className='flight-list-top-grid'>
            <div className='flight-list-top-left'>
              <div className='list-top-actions'>
                {this.renderAddItemButton()}
                {this.renderBulkToggleButton()}
              </div>
              {this.renderScopeControls()}
            </div>
            <div className='flight-list-top-right'>
              {this.renderPresetsMenu()}
              {this.renderColumnsMenu()}
              {this.renderFlightCounter()}
            </div>
          </div>
          <div className='flight-count-row'>
            {this.renderFlightCounter()}
            {this.renderPresetsMenu()}
            {this.renderColumnsMenu()}
            {this.renderBulkToggleButton()}
          </div>
          <div className='flight-scope-mobile'>
            {this.renderScopeBar()}
          </div>
          {this.renderSharedError()}
          {this.renderBulkToolbar()}
          {this.renderFilterSummary()}
          {content}
          {this.renderLoader()}
          {this.renderBulkModal()}
        </Section>

      </View>
    );
  }
}


FlightListView.propTypes = {
  history: shape({
    replace: func.isRequired
  }),
  location: shape({
    pathname: string,
    search: string
  })
};
