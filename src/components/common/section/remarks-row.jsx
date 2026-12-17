import React from 'react';
import { bool, string } from 'prop-types';
import Label from './label';
import MarkdownContent from './markdown-content';

require('./remarks-row.less');


// defined as class for testing purposes
export default class RemarksRow extends React.Component {
  render() {
    if (!this.props.value) {
      return null;
    }

    if (this.props.isMarkdown) {
      return (
        <div className='remarks-row'>
          <Label>Remarks:</Label>
          <MarkdownContent text={this.props.value} className='remarks'/>
        </div>
      );
    }

    const newLines = this.props.value.split('\n');
    const remarks = newLines.map((newLine, index) => {
      return <span key={'remark-' + index}>{newLine}<br/></span>;
    });

    return (
      <div className='remarks-row'>
        <Label>Remarks:</Label>
        <div className='remarks'>{remarks}</div>
      </div>
    );
  }
}


RemarksRow.defaultProps = {
  isMarkdown: false
};

RemarksRow.propTypes = {
  isMarkdown: bool,
  value: string
};
