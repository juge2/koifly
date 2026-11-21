import React from 'react';
import { func, node, string } from 'prop-types';

require('./modal.less');


export default class Modal extends React.Component {
  constructor() {
    super();
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleBackdropClick = this.handleBackdropClick.bind(this);
  }

  componentDidMount() {
    document.addEventListener('keydown', this.handleKeyDown);
  }

  componentWillUnmount() {
    document.removeEventListener('keydown', this.handleKeyDown);
  }

  handleKeyDown(event) {
    if (event.key === 'Escape') {
      this.props.onClose();
    }
  }

  handleBackdropClick(event) {
    if (event.target === event.currentTarget) {
      this.props.onClose();
    }
  }

  render() {
    return (
      <div className='modal-backdrop' onClick={this.handleBackdropClick}>
        <div className='modal' role='dialog' aria-modal='true' aria-label={this.props.title}>
          <div className='modal-header'>
            <div className='modal-title'>{this.props.title}</div>
            <button
              type='button'
              className='modal-close'
              aria-label='Close'
              onClick={this.props.onClose}
            >
              ×
            </button>
          </div>
          <div className='modal-body'>
            {this.props.children}
          </div>
        </div>
      </div>
    );
  }
}


Modal.propTypes = {
  children: node,
  onClose: func.isRequired,
  title: string.isRequired
};
