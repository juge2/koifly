import React from 'react';
import Button from '../common/buttons/button';
import dataService from '../../services/data-service';
import DesktopTopGrid from '../common/grids/desktop-top-grid';
import EmptyList from '../common/empty-list';
import ErrorBox from '../common/notice/error-box';
import FlightListColumnsMenu from '../flight-views/flight-list-columns-menu';
import FilterSummary from '../common/filter-summary';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SiteModel from '../../models/site';
import Table from '../common/table';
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
      columnOrder: Array.isArray(storedColumnOrder) ? storedColumnOrder : []
    };

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleColumnFilterChange = this.handleColumnFilterChange.bind(this);
    this.handleHiddenColumnsChange = this.handleHiddenColumnsChange.bind(this);
    this.handleColumnOrderChange = this.handleColumnOrderChange.bind(this);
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
            leftElement={this.renderAddItemButton()}
            rightElement={(
              <div className='site-list-top-right'>
                {this.renderColumnsMenu()}
                {this.renderSwitch()}
              </div>
            )}
          />
          <div className='flight-count-row'>
            {this.renderColumnsMenu()}
          </div>
          {this.renderFilterSummary()}
          {content}
          {this.renderLoader()}
        </Section>

      </View>
    );
  }
}
