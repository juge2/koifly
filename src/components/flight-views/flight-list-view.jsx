import React from 'react';
import { func, shape, string } from 'prop-types';
import Altitude from '../../utils/altitude';
import Button from '../common/buttons/button';
import dataService from '../../services/data-service';
import DesktopTopGrid from '../common/grids/desktop-top-grid';
import Distance from '../../utils/distance';
import EmptyList from '../common/empty-list';
import ErrorBox from '../common/notice/error-box';
import FlightModel from '../../models/flight';
import FlightListColumnsMenu from './flight-list-columns-menu';
import FlightListFilterSummary from './flight-list-filter-summary';
import MetricIcon from './metric-icon';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import Table, { getFilteredRows } from '../common/table';
import Util from '../../utils/util';
import TagsValue from '../common/section/tags-value';
import View from '../common/view';

require('./flight-list-view.less');

const HIDDEN_COLUMNS_STORAGE_KEY = 'koifly-flight-hidden-columns';
const COLUMN_ORDER_STORAGE_KEY = 'koifly-flight-column-order';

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

const formatCount = value => (value !== null && value !== undefined) ? String(value) : null;


export default class FlightListView extends React.Component {
  constructor(props) {
    super(props);
    let saved;
    let hiddenColumns;
    let columnOrder;
    try {
      saved = JSON.parse(localStorage.getItem('koifly-flight-column-filters'));

      // `null` means the user never changed the columns, so use the default
      // visible set. An empty array means the user chose to show everything.
      const storedHiddenColumns = localStorage.getItem(HIDDEN_COLUMNS_STORAGE_KEY);
      hiddenColumns = storedHiddenColumns === null ? null : JSON.parse(storedHiddenColumns);
      columnOrder = JSON.parse(localStorage.getItem(COLUMN_ORDER_STORAGE_KEY));
    } catch (e) { /* ignore */ }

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

    this.state = {
      items: null,
      loadingError: null,
      columnFilters,
      hiddenColumns: Array.isArray(hiddenColumns) ? hiddenColumns : null,
      columnOrder: Array.isArray(columnOrder) ? columnOrder : []
    };

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleColumnFilterChange = this.handleColumnFilterChange.bind(this);
    this.handleHiddenColumnsChange = this.handleHiddenColumnsChange.bind(this);
    this.handleColumnOrderChange = this.handleColumnOrderChange.bind(this);
    this.handleRowClick = this.handleRowClick.bind(this);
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

    this.setState(prev => {
      const columnFilters = Object.assign({}, prev.columnFilters, { [columnKey]: filterValue });
      localStorage.setItem('koifly-flight-column-filters', JSON.stringify(columnFilters));
      return { columnFilters };
    });
  }

  handleHiddenColumnsChange(hiddenColumns) {
    try {
      localStorage.setItem(HIDDEN_COLUMNS_STORAGE_KEY, JSON.stringify(hiddenColumns));
    } catch (e) { /* ignore */ }
    this.setState({ hiddenColumns });
  }

  handleColumnOrderChange(columnOrder) {
    try {
      localStorage.setItem(COLUMN_ORDER_STORAGE_KEY, JSON.stringify(columnOrder));
    } catch (e) { /* ignore */ }
    this.setState({ columnOrder });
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
    try {
      localStorage.setItem('koifly-last-flight-list', JSON.stringify(orderedIds));
    } catch (e) { /* ignore */ }
    navigationService.goToItemView(FlightModel.keys.single, itemId);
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

      return { columnFilters };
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

  getColumns() {
    return [
      {
        key: 'formattedDate',
        label: 'Date',
        defaultSortingDirection: false,
        sortingKey: 'dateNum',
        secondarySortingKey: 'time',
        filter: { type: 'range', format: 'date' },
        icon: <MetricIcon name='date' size='small'/>
      },
      {
        key: 'siteName',
        label: 'Site',
        defaultSortingDirection: true,
        filter: { type: 'select' },
        icon: <MetricIcon name='site' size='small'/>
      },
      {
        key: 'pilotName',
        label: 'Pilot',
        defaultSortingDirection: true,
        filter: { type: 'select' },
        icon: <MetricIcon name='pilot' size='small'/>
      },
      {
        key: 'formattedGliderName',
        label: 'Glider',
        defaultSortingDirection: true,
        sortingKey: 'gliderName',
        filter: { type: 'select' },
        icon: <MetricIcon name='glider' size='small'/>
      },
      {
        key: 'formattedAirtime',
        label: 'Airtime',
        defaultSortingDirection: false,
        sortingKey: 'airtime',
        filter: { type: 'range' },
        icon: <MetricIcon name='airtime' size='small'/>
      },
      {
        key: 'formattedAltitude',
        label: 'Altitude',
        defaultSortingDirection: false,
        sortingKey: 'altitude',
        filter: { type: 'range' },
        icon: <MetricIcon name='maxAltitude' size='small'/>
      },
      {
        key: 'formattedAltitudeAboveGround',
        label: 'Altitude above ground',
        defaultSortingDirection: false,
        sortingKey: 'altitudeAboveGround',
        filter: { type: 'range' },
        icon: <MetricIcon name='maxAltitude' size='small'/>
      },
      {
        key: 'formattedAltitudeAboveLaunch',
        label: 'Altitude above launch',
        defaultSortingDirection: false,
        sortingKey: 'altitudeAboveLaunch',
        filter: { type: 'range' },
        icon: <MetricIcon name='aboveLaunch' size='small'/>
      },
      {
        key: 'formattedAltitudeGain',
        label: 'Altitude gain',
        defaultSortingDirection: false,
        sortingKey: 'altitudeGain',
        filter: { type: 'range' },
        icon: <MetricIcon name='altitudeGain' size='small'/>
      },
      {
        key: 'formattedTowClimb',
        label: 'Tow climb',
        defaultSortingDirection: false,
        sortingKey: 'towClimb',
        filter: { type: 'range' },
        icon: <MetricIcon name='towClimb' size='small'/>
      },
      {
        key: 'formattedTowTime',
        label: 'Tow time',
        defaultSortingDirection: false,
        sortingKey: 'towTime',
        filter: { type: 'range' },
        icon: <MetricIcon name='towTime' size='small'/>
      },
      {
        key: 'formattedXcDistance',
        label: 'XC distance',
        defaultSortingDirection: false,
        sortingKey: 'xcDistance',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcDistance' size='small'/>
      },
      {
        key: 'tags',
        label: 'Tags',
        defaultSortingDirection: true,
        filter: { type: 'tags' },
        renderCell: row => <TagsValue tags={row.tags}/>
      },
      {
        key: 'xcCategory',
        label: 'XC category',
        defaultSortingDirection: true,
        filter: { type: 'select' },
        icon: <MetricIcon name='xcCategory' size='small'/>
      },
      {
        key: 'formattedXcScoreXcontest',
        label: 'XContest score',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreXcontest',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedXcScoreDhvxc',
        label: 'DHV-XC score',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreDhvxc',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedXcScoreOlcphg',
        label: 'OLC-PHG score',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreOlcphg',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedXcScoreFfvl',
        label: 'FFVL score',
        defaultSortingDirection: false,
        sortingKey: 'xcScoreFfvl',
        filter: { type: 'range' },
        icon: <MetricIcon name='xcScore' size='small'/>
      },
      {
        key: 'formattedGroundDistance',
        label: 'Ground distance',
        defaultSortingDirection: false,
        sortingKey: 'groundDistance',
        filter: { type: 'range' },
        icon: <MetricIcon name='groundDistance' size='small'/>
      },
      {
        key: 'formattedAverageGroundSpeed',
        label: 'Avg ground speed',
        defaultSortingDirection: false,
        sortingKey: 'averageGroundSpeed',
        filter: { type: 'range' },
        icon: <MetricIcon name='groundSpeed' size='small'/>
      },
      {
        key: 'formattedCircleCount',
        label: 'Circles',
        defaultSortingDirection: false,
        sortingKey: 'circleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='totalCircles' size='small'/>
      },
      {
        key: 'formattedLeftCircleCount',
        label: 'Left circles',
        defaultSortingDirection: false,
        sortingKey: 'leftCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='leftRightCircles' size='small'/>
      },
      {
        key: 'formattedRightCircleCount',
        label: 'Right circles',
        defaultSortingDirection: false,
        sortingKey: 'rightCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='leftRightCircles' size='small'/>
      },
      {
        key: 'formattedFlatCircleCount',
        label: 'Flat circles',
        defaultSortingDirection: false,
        sortingKey: 'flatCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='flatCircle' tone='flat' size='small'/>
      },
      {
        key: 'formattedThermalCircleCount',
        label: 'Thermal circles',
        defaultSortingDirection: false,
        sortingKey: 'thermalCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='thermalCircle' tone='thermal' size='small'/>
      },
      {
        key: 'formattedDownCircleCount',
        label: 'Down circles',
        defaultSortingDirection: false,
        sortingKey: 'downCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='downCircle' tone='down' size='small'/>
      },
      {
        key: 'formattedSpiralCircleCount',
        label: 'Spiral circles',
        defaultSortingDirection: false,
        sortingKey: 'spiralCircleCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='spiralCircle' tone='spiral' size='small'/>
      },
      {
        key: 'formattedThermalEventCount',
        label: 'Thermals',
        defaultSortingDirection: false,
        sortingKey: 'thermalEventCount',
        filter: { type: 'range' },
        icon: <MetricIcon name='thermalEvents' tone='thermal' size='small'/>
      },
      {
        key: 'formattedThermalGainAvg',
        label: 'Avg thermal gain',
        defaultSortingDirection: false,
        sortingKey: 'thermalGainAvg',
        filter: { type: 'range' },
        icon: <MetricIcon name='avgThermalGain' tone='thermal' size='small'/>
      },
      {
        key: 'formattedThermalGainMax',
        label: 'Max thermal gain',
        defaultSortingDirection: false,
        sortingKey: 'thermalGainMax',
        filter: { type: 'range' },
        icon: <MetricIcon name='maxThermalGain' tone='thermal' size='small'/>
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

    // Append columns that are missing from a saved order (e.g. after adding
    // a new statistic column) so they still show up.
    columns.forEach(column => {
      if (columnsByKey[column.key]) {
        orderedColumns.push(column);
      }
    });

    return orderedColumns;
  }

  getRows() {
    return (this.state.items || []).map(flight => (
      Object.assign({}, flight, {
        dateNum: Number(flight.date.replace(/-/g, '')),
        formattedDate: Util.formatDateAndTime(flight.date, flight.time),
        formattedGliderName: Util.formatText(flight.gliderName),
        formattedAltitude: Altitude.formatAltitudeShort(flight.altitude),
        formattedAirtime: Util.formatTime(flight.airtime),
        formattedAltitudeAboveLaunch: Altitude.formatAltitudeShort(flight.altitudeAboveLaunch),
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
        formattedThermalGainMax: Altitude.formatAltitudeShort(flight.thermalGainMax)
      })
    ));
  }

  renderLoader() {
    return (this.state.items === null) ? <SectionLoader/> : null;
  }

  renderEmptyList() {
    if (this.state.items && this.state.items.length === 0) {
      return <EmptyList ofWhichItems={FlightModel.keys.plural} onAdding={this.handleAddItem}/>;
    }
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

  renderColumnsMenu() {
    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <FlightListColumnsMenu
        columns={this.getOrderedColumns()}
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
      />
    );
  }

  renderTable() {
    const columns = this.getOrderedColumns();
    const rows = this.getRows();
    const currentPilotName = dataService.store.pilot && (dataService.store.pilot.userName || dataService.store.pilot.email);

    return (
      <div className='flight-list-table'>
        <Table
          columns={columns}
          rows={rows}
          hiddenColumns={this.getHiddenColumns()}
          columnFilters={this.state.columnFilters}
          onColumnFilterChange={this.handleColumnFilterChange}
          currentPilotName={currentPilotName}
          initialSortingField='date'
          storageKey='koifly-flight-sorting'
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
              <div className='flight-list-top-right'>
                {this.renderColumnsMenu()}
                {this.renderFlightCounter()}
              </div>
            )}
          />
          <div className='flight-count-row'>
            {this.renderFlightCounter()}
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


FlightListView.propTypes = {
  history: shape({
    replace: func.isRequired
  }),
  location: shape({
    pathname: string,
    search: string
  })
};
