import React from 'react';
import { shape, string } from 'prop-types';
import { Link } from 'react-router-dom';
import AppLink from '../common/app-link';
import BreadCrumbs from '../common/bread-crumbs';
import dataService from '../../services/data-service';
import ErrorBox from '../common/notice/error-box';
import GliderModel from '../../models/glider';
import GliderInspection from './glider-inspection';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import RemarksRow from '../common/section/remarks-row';
import RowContent from '../common/section/row-content';
import TagsValue from '../common/section/tags-value';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionRow from '../common/section/section-row';
import SectionTitle from '../common/section/section-title';
import Util from '../../utils/util';
import View from '../common/view';


export default class GliderView extends React.Component {
  constructor() {
    super();
    this.state = {
      item: null, // no data received
      loadingError: null
    };

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.handleEditItem = this.handleEditItem.bind(this);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.match.params.id !== this.props.match.params.id) {
      this.handleStoreModified();
    }
  }

  /**
   * Once store data was modified or on initial rendering,
   * requests for presentational data form the Model
   * and updates component's state
   */
  handleStoreModified() {
    const storeContent = GliderModel.getItemOutput(this.props.match.params.id);

    if (storeContent && storeContent.error) {
      this.setState({ loadingError: storeContent.error });
    } else {
      this.setState({
        item: storeContent,
        loadingError: null
      });
    }
  }

  handleGoToListView() {
    navigationService.goToListView(GliderModel.keys.plural);
  }

  handleEditItem() {
    navigationService.goToEditView(GliderModel.keys.single, this.props.match.params.id);
  }

  renderNavigationMenu() {
    return <NavigationMenu currentView={GliderModel.getModelKey()}/>;
  }

  renderSimpleLayout(children) {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu
          leftButtonCaption='Back'
          onLeftClick={this.handleGoToListView}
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

  renderMobileTopMenu() {
    const isOwnItem = this.state.item.pilotId === dataService.store.pilot.id;
    return (
      <MobileTopMenu
        leftButtonCaption='Back'
        rightButtonCaption={isOwnItem ? 'Edit' : undefined}
        onLeftClick={this.handleGoToListView}
        onRightClick={isOwnItem ? this.handleEditItem : undefined}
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

    const flightsThisYearSuffix = this.state.item.flightNumThisYear
      ? `, incl. this year: ${this.state.item.flightNumThisYear}`
      : '';
    const flightsHref = `/flights?gliderName=${encodeURIComponent(this.state.item.name)}`;

    return (
      <View onStoreModified={this.handleStoreModified}>
        {this.renderMobileTopMenu()}
        {this.renderNavigationMenu()}

        <Section onEditClick={this.state.item.pilotId === dataService.store.pilot.id ? this.handleEditItem : undefined}>
          <BreadCrumbs
            elements={[
              <Link to='/gliders'>Gliders</Link>,
              this.state.item.name
            ]}
          />

          <SectionTitle>
            {this.state.item.name}
          </SectionTitle>

          <SectionRow>
            <RowContent
              label='Total flights:'
              value={(
                <span>
                  <AppLink className='x-no-underline' href={flightsHref}>{this.state.item.trueFlightNum}</AppLink>
                  {flightsThisYearSuffix}
                </span>
              )}
            />
          </SectionRow>

          <SectionRow>
            <RowContent
              label='Total airtime:'
              value={Util.formatTime(this.state.item.trueAirtime)}
            />
          </SectionRow>

          <SectionTitle isSubtitle={true}>
            Glider characteristics
          </SectionTitle>

          <SectionRow>
            <RowContent label='Type:' value={Util.formatText(this.state.item.gliderType)}/>
          </SectionRow>

          <SectionRow>
            <RowContent label='Manufacturer:' value={Util.formatText(this.state.item.manufacturer)}/>
          </SectionRow>

          <SectionRow>
            <RowContent label='Size:' value={Util.formatText(this.state.item.size)}/>
          </SectionRow>

          <SectionRow>
            <RowContent label='EN Class:' value={Util.formatText(this.state.item.enClass)}/>
          </SectionRow>

          <SectionRow>
            <RowContent label='Serial number:' value={Util.formatText(this.state.item.serialNumber)}/>
          </SectionRow>

          <SectionRow>
            <RowContent label='Manufacture date:' value={Util.formatText(Util.formatDate(this.state.item.manufactureDate))}/>
          </SectionRow>

          <SectionRow>
            <RowContent label='Buy date:' value={Util.formatText(Util.formatDate(this.state.item.buyDate))}/>
          </SectionRow>

          <SectionRow>
            <RowContent label='Tags:' value={<TagsValue tags={this.state.item.tags}/>}/>
          </SectionRow>

          <SectionTitle isSubtitle={true}>
            Usage before Koifly
          </SectionTitle>

          <SectionRow>
            <RowContent
              label='Flights:'
              value={this.state.item.initialFlightNum}
            />
          </SectionRow>

          <SectionRow>
            <RowContent
              label='Airtime:'
              value={Util.formatTime(this.state.item.initialAirtime)}
            />
          </SectionRow>

          <GliderInspection glider={this.state.item}/>

          <RemarksRow value={this.state.item.remarks}/>

        </Section>
      </View>
    );
  }
}


GliderView.propTypes = {
  match: shape({
    params: shape({
      id: string.isRequired // url args
    }).isRequired
  }).isRequired
};
