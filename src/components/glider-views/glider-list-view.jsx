import React from 'react';
import Button from '../common/buttons/button';
import dataService from '../../services/data-service';
import DesktopTopGrid from '../common/grids/desktop-top-grid';
import EmptyList from '../common/empty-list';
import ErrorBox from '../common/notice/error-box';
import FlightListColumnsMenu from '../flight-views/flight-list-columns-menu';
import FlightListFilterSummary from '../flight-views/flight-list-filter-summary';
import GliderModel from '../../models/glider';
import MetricIcon from '../flight-views/metric-icon';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import Table from '../common/table';
import Util from '../../utils/util';
import TagsValue from '../common/section/tags-value';
import View from '../common/view';
import uiStateService from '../../services/ui-state-service';

require('./glider-list-view.less');

const DEFAULT_VISIBLE_COLUMN_KEYS = [
  'name',
  'pilotName',
  'trueFlightNum',
  'formattedAirtime'
];

const COLUMN_GROUPS = [
  { key: 'base', label: 'Base' },
  { key: 'glider', label: 'Glider' },
  { key: 'inspection', label: 'Inspection' }
];

const dateToNumber = date => date ? Number(date.replace(/-/g, '')) : null;


export default class GliderListView extends React.Component {
  constructor() {
    super();
    const saved = uiStateService.getSetting('gliderListFilters', {});
    const storedHiddenColumns = uiStateService.getSetting('gliderListHiddenColumns', null);
    const storedColumnOrder = uiStateService.getSetting('gliderListColumnOrder', []);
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
      uiStateService.setSetting('gliderListFilters', columnFilters);
      return { columnFilters };
    });
  }

  handleHiddenColumnsChange(hiddenColumns) {
    uiStateService.setSetting('gliderListHiddenColumns', hiddenColumns);
    this.setState({ hiddenColumns });
  }

  handleColumnOrderChange(columnOrder) {
    uiStateService.setSetting('gliderListColumnOrder', columnOrder);
    this.setState({ columnOrder });
  }

  /**
   * Once store data was modified or on initial rendering,
   * requests for presentational data form the Model and updates component's state
   */
  handleStoreModified() {
    const storeContent = GliderModel.getListOutput();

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
    navigationService.goToNewItemView(GliderModel.keys.single);
  }

  handleRowClick(itemId) {
    navigationService.goToItemView(GliderModel.keys.single, itemId);
  }

  getColumns() {
    return [
      {
        key: 'name',
        label: 'Name',
        group: 'glider',
        defaultSortingDirection: true,
        filter: { type: 'select' },
        icon: <MetricIcon name='glider' size='small'/>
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
        key: 'trueFlightNum',
        label: 'Flights',
        group: 'base',
        defaultSortingDirection: false,
        filter: { type: 'range' },
        icon: <MetricIcon name='flightNumber' size='small'/>
      },
      {
        key: 'formattedAirtime',
        label: 'Airtime',
        group: 'base',
        defaultSortingDirection: false,
        sortingKey: 'trueAirtime',
        filter: { type: 'range' },
        icon: <MetricIcon name='airtime' size='small'/>
      },
      {
        key: 'size',
        label: 'Size',
        group: 'glider',
        defaultSortingDirection: true,
        filter: { type: 'select' }
      },
      {
        key: 'enClass',
        label: 'EN Class',
        group: 'glider',
        defaultSortingDirection: true,
        filter: { type: 'select' }
      },
      {
        key: 'gliderType',
        label: 'Type',
        group: 'glider',
        defaultSortingDirection: true,
        filter: { type: 'select' }
      },
      {
        key: 'serialNumber',
        label: 'Serial number',
        group: 'glider',
        defaultSortingDirection: true,
        filter: { type: 'select' }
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
        key: 'formattedManufactureDate',
        label: 'Manufacture date',
        group: 'glider',
        defaultSortingDirection: false,
        sortingKey: 'manufactureDateNum',
        filter: { type: 'range', format: 'date' },
        icon: <MetricIcon name='date' size='small'/>
      },
      {
        key: 'formattedBuyDate',
        label: 'Buy date',
        group: 'glider',
        defaultSortingDirection: false,
        sortingKey: 'buyDateNum',
        filter: { type: 'range', format: 'date' },
        icon: <MetricIcon name='date' size='small'/>
      },
      {
        key: 'formattedInspectionDue',
        label: 'Inspection due',
        group: 'inspection',
        defaultSortingDirection: false,
        sortingKey: 'inspectionDue',
        filter: { type: 'select', dataKey: 'inspectionDueLabel' }
      },
      {
        key: 'formattedLastInspectionDate',
        label: 'Last inspection',
        group: 'inspection',
        defaultSortingDirection: false,
        sortingKey: 'lastInspectionDateNum',
        filter: { type: 'range', format: 'date' },
        icon: <MetricIcon name='date' size='small'/>
      },
      {
        key: 'formattedNextInspectionDate',
        label: 'Next inspection',
        group: 'inspection',
        defaultSortingDirection: false,
        sortingKey: 'nextInspectionDateNum',
        filter: { type: 'range', format: 'date' },
        icon: <MetricIcon name='date' size='small'/>
      },
      {
        key: 'formattedAirtimeSinceInspection',
        label: 'Airtime since inspection',
        group: 'inspection',
        defaultSortingDirection: false,
        sortingKey: 'airtimeSinceInspection',
        filter: { type: 'range' },
        icon: <MetricIcon name='airtime' size='small'/>
      },
      {
        key: 'formattedInspectionInterval',
        label: 'Inspection interval',
        group: 'inspection',
        defaultSortingDirection: true,
        sortingKey: 'inspectionIntervalMonths',
        filter: { type: 'range' }
      }
    ];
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
    return (this.state.items || []).map(glider => (
      Object.assign({}, glider, {
        formattedAirtime: Util.formatTime(glider.trueAirtime),
        formattedManufactureDate: Util.formatDate(glider.manufactureDate),
        manufactureDateNum: dateToNumber(glider.manufactureDate),
        formattedBuyDate: Util.formatDate(glider.buyDate),
        buyDateNum: dateToNumber(glider.buyDate),
        formattedInspectionDue: glider.inspectionDue ? 'Due' : null,
        inspectionDueLabel: glider.inspectionDue ? 'Due' : 'Not due',
        formattedLastInspectionDate: Util.formatDate(glider.lastInspectionDate),
        lastInspectionDateNum: dateToNumber(glider.lastInspectionDate),
        formattedNextInspectionDate: Util.formatDate(glider.nextInspectionDate),
        nextInspectionDateNum: dateToNumber(glider.nextInspectionDate),
        formattedAirtimeSinceInspection: Util.formatTime(glider.airtimeSinceInspection),
        formattedInspectionInterval: `${glider.inspectionIntervalMonths} months / ${glider.inspectionIntervalHours} h`
      })
    ));
  }

  renderError() {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu header='Gliders'/>
        {this.renderNavigationMenu()}
        <ErrorBox error={this.state.loadingError} onTryAgain={this.handleStoreModified}/>
      </View>
    );
  }

  renderLoader() {
    return (this.state.items === null) ? <SectionLoader/> : null;
  }

  renderEmptyList() {
    if (this.state.items && this.state.items.length === 0) {
      return <EmptyList ofWhichItems={GliderModel.keys.plural} onAdding={this.handleAddItem}/>;
    }
  }

  renderNavigationMenu() {
    return <NavigationMenu currentView={GliderModel.getModelKey()}/>;
  }

  renderAddItemButton() {
    return <Button caption='Add Glider' onClick={this.handleAddItem}/>;
  }

  renderMobileTopMenu() {
    return (
      <MobileTopMenu
        header='Gliders'
        rightButtonCaption='Add'
        onRightClick={this.handleAddItem}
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
    if (!this.state.items || this.state.items.length === 0) {
      return null;
    }

    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <FlightListFilterSummary
        columns={this.getOrderedColumns()}
        columnFilters={this.state.columnFilters}
        rows={this.getRows()}
        currentPilotName={currentPilotName}
        onChange={this.handleColumnFilterChange}
        uiStateKey='gliderListFilterCollapsed'
      />
    );
  }

  renderTable() {
    const columns = this.getOrderedColumns();
    const rows = this.getRows();
    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <div className='glider-list-table'>
        <Table
          columns={columns}
          rows={rows}
          hiddenColumns={this.getHiddenColumns()}
          columnFilters={this.state.columnFilters}
          onColumnFilterChange={this.handleColumnFilterChange}
          currentPilotName={currentPilotName}
          initialSortingField='name'
          uiStateKey='gliderListSorting'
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
            rightElement={this.renderColumnsMenu()}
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
