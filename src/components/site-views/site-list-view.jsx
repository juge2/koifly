import React from 'react';
import BulkEditModal from '../common/bulk-edit-modal';
import BulkEditToggleButton from '../common/bulk-edit-toggle-button';
import BulkEditToolbar from '../common/bulk-edit-toolbar';
import Button from '../common/buttons/button';
import dataService from '../../services/data-service';
import DesktopTopGrid from '../common/grids/desktop-top-grid';
import EmptyList from '../common/empty-list';
import ErrorBox from '../common/notice/error-box';
import FlightListColumnsMenu from '../flight-views/flight-list-columns-menu';
import FilterSummary from '../common/filter-summary';
import ListCount from '../common/list-count';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SiteModel from '../../models/site';
import Table, { getFilteredRows } from '../common/table';
import TagsValue from '../common/section/tags-value';
import Util from '../../utils/util';
import View from '../common/view';
import uiStateService from '../../services/ui-state-service';
import {
  buildSiteListRows,
  DEFAULT_VISIBLE_SITE_COLUMN_KEYS
} from '../../utils/site-list';

require('./site-list-view.less');

const COLUMN_GROUPS = [
  { key: 'base', label: 'Base' }
];


export default class SiteListView extends React.Component {
  constructor() {
    super();
    const saved = uiStateService.getSetting('siteListFilters', {});
    const storedHiddenColumns = uiStateService.getSetting('siteListHiddenColumns', null);
    const storedColumnOrder = uiStateService.getSetting('siteListColumnOrder', []);
    this.state = {
      items: null,
      loadingError: null,
      columnFilters: saved || {},
      hiddenColumns: Array.isArray(storedHiddenColumns) ? storedHiddenColumns : null,
      columnOrder: Array.isArray(storedColumnOrder) ? storedColumnOrder : [],
      bulkMode: false,
      selectedIds: [],
      bulkAction: null
    };

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleColumnFilterChange = this.handleColumnFilterChange.bind(this);
    this.handleHiddenColumnsChange = this.handleHiddenColumnsChange.bind(this);
    this.handleColumnOrderChange = this.handleColumnOrderChange.bind(this);
    this.handleToggleBulkMode = this.handleToggleBulkMode.bind(this);
    this.handleBulkSelectionChange = this.handleBulkSelectionChange.bind(this);
    this.handleBulkSelectAll = this.handleBulkSelectAll.bind(this);
    this.handleBulkClearSelection = this.handleBulkClearSelection.bind(this);
    this.handleBulkEdit = this.handleBulkEdit.bind(this);
    this.handleBulkDelete = this.handleBulkDelete.bind(this);
    this.handleBulkActionClose = this.handleBulkActionClose.bind(this);
    this.handleBulkCompleted = this.handleBulkCompleted.bind(this);
    this.isBulkRowSelectable = this.isBulkRowSelectable.bind(this);
  }

  handleColumnFilterChange(columnKey, filterValue) {
    this.setState(prev => {
      const columnFilters = Object.assign({}, prev.columnFilters, { [columnKey]: filterValue });
      uiStateService.setSetting('siteListFilters', columnFilters);
      return { columnFilters };
    });
  }

  handleHiddenColumnsChange(hiddenColumns) {
    uiStateService.setSetting('siteListHiddenColumns', hiddenColumns);
    this.setState({ hiddenColumns });
  }

  handleColumnOrderChange(columnOrder) {
    uiStateService.setSetting('siteListColumnOrder', columnOrder);
    this.setState({ columnOrder });
  }

  /**
   * Once store data was modified or on initial rendering,
   * requests for presentational data form the Model and updates component's state
   */
  handleStoreModified() {
    const storeContent = SiteModel.getListOutput();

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
    navigationService.goToNewItemView(SiteModel.keys.single);
  }

  handleRowClick(itemId) {
    navigationService.goToItemView(SiteModel.keys.single, itemId);
  }

  handleToggleBulkMode() {
    this.setState(prev => ({
      bulkMode: !prev.bulkMode,
      selectedIds: [],
      bulkAction: null
    }));
  }

  handleBulkSelectionChange(selectedIds) {
    this.setState({ selectedIds });
  }

  handleBulkSelectAll() {
    const rows = getFilteredRows(this.getRows(), this.getOrderedColumns(), this.state.columnFilters)
      .filter(this.isBulkRowSelectable);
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

  isBulkRowSelectable(row) {
    const pilot = dataService.store.pilot;
    return Boolean(pilot && row && row.pilotId !== null && row.pilotId !== undefined &&
      Number(row.pilotId) === Number(pilot.id));
  }

  getColumns() {
    return [
      {
        key: 'name',
        label: 'Name',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'select' }
      },
      {
        key: 'location',
        label: 'Location',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'select' }
      },
      {
        key: 'formattedAltitude',
        label: 'Altitude',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'launchAltitude',
        filter: { type: 'range' }
      },
      {
        key: 'launchType',
        label: 'Launch',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'select' }
      },
      {
        key: 'pilots',
        label: 'Pilots',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'tags', dataKey: 'pilotNames' },
        renderCell: row => Util.formatText(row.pilots)
      },
      {
        key: 'startCountAll',
        label: 'Start count (all)',
        group: 'base',
        defaultSortingDirection: false,
        filter: { type: 'range' },
        renderCell: row => String(row.startCountAll)
      },
      {
        key: 'startCountMy',
        label: 'Start count (my)',
        group: 'base',
        defaultSortingDirection: false,
        filter: { type: 'range' },
        renderCell: row => String(row.startCountMy)
      },
      {
        key: 'tags',
        label: 'Tags',
        group: 'base',
        defaultSortingDirection: true,
        filter: { type: 'tags' },
        renderCell: row => <TagsValue tags={row.tags}/>
      }
    ];
  }

  getHiddenColumns() {
    if (this.state.hiddenColumns !== null) {
      return this.state.hiddenColumns;
    }

    return this.getColumns()
      .map(column => column.key)
      .filter(key => DEFAULT_VISIBLE_SITE_COLUMN_KEYS.indexOf(key) === -1);
  }

  getOrderedColumns() {
    const columns = this.getColumns();
    const columnsByKey = {};
    columns.forEach(column => {
      columnsByKey[column.key] = column;
    });

    const orderedColumns = [];
    (this.state.columnOrder || []).forEach(key => {
      if (columnsByKey[key]) {
        orderedColumns.push(columnsByKey[key]);
        delete columnsByKey[key];
      }
    });

    columns.forEach(column => {
      if (columnsByKey[column.key]) {
        orderedColumns.push(column);
      }
    });

    return orderedColumns;
  }

  getRows() {
    return buildSiteListRows(this.state.items);
  }

  renderMobileTopMenu() {
    return (
      <MobileTopMenu
        header='Sites'
        leftButtonCaption='Map'
        rightButtonCaption='Add'
        onLeftClick={navigationService.goToSiteMapView}
        onRightClick={this.handleAddItem}
      />
    );
  }

  renderError() {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu header='Sites'/>
        {this.renderNavigationMenu()}
        <ErrorBox error={this.state.loadingError} onTryAgain={this.handleStoreModified}/>;
      </View>
    );
  }

  renderSwitch() {
    return (
      <div className='site-view-switch' onClick={navigationService.goToSiteMapView}>
        <div className='switch-icon map-icon'>
          <img src='/static/icons/site-map-switch.svg' width='30px'/>
        </div>
        <div className='switch-text map-text'>
          <div>Map</div>
        </div>
      </div>
    );
  }

  renderLoader() {
    return (this.state.items === null) ? <SectionLoader/> : null;
  }

  renderEmptyList() {
    if (this.state.items && this.state.items.length === 0) {
      return <EmptyList ofWhichItems={SiteModel.keys.plural} onAdding={this.handleAddItem}/>;
    }
  }

  renderNavigationMenu() {
    return <NavigationMenu currentView={SiteModel.getModelKey()}/>;
  }

  renderAddItemButton() {
    return <Button caption='Add Site' onClick={this.handleAddItem}/>;
  }

  renderBulkToggleButton() {
    return (
      <BulkEditToggleButton
        isActive={this.state.bulkMode}
        isEnabled={true}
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
        dataType='site'
        mode={this.state.bulkAction}
        selectedRows={selectedRows}
        onClose={this.handleBulkActionClose}
        onCompleted={this.handleBulkCompleted}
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

  renderCounter() {
    const rows = this.getRows();
    const shown = getFilteredRows(rows, this.getOrderedColumns(), this.state.columnFilters).length;
    return (
      <ListCount
        shown={shown}
        total={rows.length}
        singularLabel='site'
        pluralLabel='sites'
      />
    );
  }

  renderFilterSummary() {
    if (!this.state.items || this.state.items.length === 0) {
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
        uiStateKey='siteListFilterCollapsed'
      />
    );
  }

  renderTable() {
    const columns = this.getOrderedColumns();
    const rows = this.getRows();
    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <div className='site-list-table list-table'>
        <Table
          columns={columns}
          rows={rows}
          hiddenColumns={this.getHiddenColumns()}
          columnFilters={this.state.columnFilters}
          onColumnFilterChange={this.handleColumnFilterChange}
          currentPilotName={currentPilotName}
          initialSortingField='name'
          uiStateKey='siteListSorting'
          onRowClick={this.handleRowClick}
          isBulkMode={this.state.bulkMode}
          selectedIds={this.state.selectedIds}
          onSelectionChange={this.handleBulkSelectionChange}
          isRowSelectable={this.isBulkRowSelectable}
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
          <DesktopTopGrid
            leftElement={(
              <div className='list-top-actions'>
                {this.renderSwitch()}
                {this.renderAddItemButton()}
                {this.renderBulkToggleButton()}
              </div>
            )}
            rightElement={(
              <div className='list-top-right'>
                {this.renderColumnsMenu()}
                {this.renderCounter()}
              </div>
            )}
          />
          <div className='flight-count-row'>
            {this.renderCounter()}
            {this.renderColumnsMenu()}
            {this.renderBulkToggleButton()}
          </div>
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
