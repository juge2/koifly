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
      hiddenColumns,
      columnOrder
    };

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleColumnFilterChange = this.handleColumnFilterChange.bind(this);
    this.handleHiddenColumnsChange = this.handleHiddenColumnsChange.bind(this);
    this.handleColumnOrderChange = this.handleColumnOrderChange.bind(this);
    this.handleRowClick = this.handleRowClick.bind(this);

    this.columnsCache = null;
    this.rowsCache = null;
    this.orderedColumnsCache = null;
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
      uiStateService.setSetting('flightListFilters', columnFilters);
      return { columnFilters };
    });
  }

  handleHiddenColumnsChange(hiddenColumns) {
    uiStateService.setSetting('flightListHiddenColumns', hiddenColumns);
    this.setState({ hiddenColumns });
  }

  handleColumnOrderChange(columnOrder) {
    uiStateService.setSetting('flightListColumnOrder', columnOrder);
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

  getRows() {
    const items = this.state.items || [];
    if (this.rowsCache && this.rowsCache.items === items) {
      return this.rowsCache.rows;
    }

    const rows = items.map(flight => (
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
      })
    ));
    this.rowsCache = { items, rows };
    return rows;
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
          uiStateKey='flightListSorting'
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
