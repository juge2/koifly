import React from 'react';
import GliderInspectionNotice from './common/notice/glider-inspection-notice';
import Header from './common/menu/header';

require('./koifly.less');


// defined as class for testing purposes
export default class Koifly extends React.Component {
  constructor() {
    super();
    this.state = {
      inspectionBannerHeight: 0
    };

    this.handleInspectionBannerHeight = this.handleInspectionBannerHeight.bind(this);
  }

  handleInspectionBannerHeight(height) {
    if (height !== this.state.inspectionBannerHeight) {
      this.setState({ inspectionBannerHeight: height });
    }
  }

  render() {
    return (
      <div>
        <Header/>
        <GliderInspectionNotice onHeightChange={this.handleInspectionBannerHeight}/>
        <div
          className='content'
          style={{ '--inspection-banner-height': `${this.state.inspectionBannerHeight}px` }}
        >
          {this.props.children}
        </div>
      </div>
    );
  }
}
