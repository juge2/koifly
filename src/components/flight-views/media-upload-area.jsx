import React from 'react';
import { bool, func, node, string } from 'prop-types';

require('./media-uploader.less');


export default class MediaUploadArea extends React.Component {
  constructor() {
    super();
    this.state = { isDragging: false };
    this.fileInput = null;
    this.setFileInputRef = this.setFileInputRef.bind(this);
    this.handleButtonClick = this.handleButtonClick.bind(this);
    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleDragEnter = this.handleDragEnter.bind(this);
    this.handleDragOver = this.handleDragOver.bind(this);
    this.handleDragLeave = this.handleDragLeave.bind(this);
    this.handleDrop = this.handleDrop.bind(this);
  }

  handleButtonClick() {
    if (!this.props.isDisabled && this.fileInput) {
      this.fileInput.click();
    }
  }

  handleInputChange(event) {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (files.length) {
      this.props.onFiles(files);
    }
  }

  handleDragEnter(event) {
    if (this.props.isDisabled) {
      return;
    }
    event.preventDefault();
    this.setState({ isDragging: true });
  }

  handleDragOver(event) {
    if (this.props.isDisabled) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (!this.state.isDragging) {
      this.setState({ isDragging: true });
    }
  }

  handleDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      this.setState({ isDragging: false });
    }
  }

  handleDrop(event) {
    event.preventDefault();
    this.setState({ isDragging: false });
    if (this.props.isDisabled) {
      return;
    }
    const files = event.dataTransfer && event.dataTransfer.files
      ? Array.from(event.dataTransfer.files)
      : [];
    if (files.length) {
      this.props.onFiles(files);
    }
  }

  setFileInputRef(element) {
    this.fileInput = element;
  }

  render() {
    const { isCompact, isDisabled, label, hint } = this.props;
    const className = [
      'media-upload-area',
      isCompact ? 'x-compact' : '',
      this.state.isDragging ? 'x-dragging' : '',
      isDisabled ? 'x-disabled' : ''
    ].filter(Boolean).join(' ');

    return (
      <div
        className={className}
        onDragEnter={this.handleDragEnter}
        onDragOver={this.handleDragOver}
        onDragLeave={this.handleDragLeave}
        onDrop={this.handleDrop}
      >
        <input
          className='media-upload-input'
          type='file'
          multiple={true}
          ref={this.setFileInputRef}
          onChange={this.handleInputChange}
          disabled={isDisabled}
          tabIndex={-1}
          aria-hidden='true'
        />
        <button
          type='button'
          className='media-upload-button'
          onClick={this.handleButtonClick}
          disabled={isDisabled}
        >
          {label}
        </button>
        {!isCompact && (
          <span className='media-upload-hint'>{hint}</span>
        )}
      </div>
    );
  }
}


MediaUploadArea.defaultProps = {
  hint: 'or drop photos/videos here',
  isCompact: false,
  isDisabled: false,
  label: 'Upload media'
};

MediaUploadArea.propTypes = {
  hint: node,
  isCompact: bool,
  isDisabled: bool,
  label: string,
  onFiles: func.isRequired
};


