import React from 'react';
import { func, node, object, string } from 'prop-types';

require('./modal.less');


export default class Modal extends React.Component {
  constructor() {
    super();
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleBackdropMouseDown = this.handleBackdropMouseDown.bind(this);
    this.handleBackdropClick = this.handleBackdropClick.bind(this);
    this.mouseDownOnBackdrop = false;
  }

  componentDidMount() {
    document.addEventListener('keydown', this.handleKeyDown);
  }

  componentWillUnmount() {
    document.removeEventListener('keydown', this.handleKeyDown);
  }

  handleKeyDown(event) {
    if (event.key === 'Escape') {
      if (this.props.onEscape) {
        this.props.onEscape(event);
      } else {
        this.props.onClose();
      }
    }
  }

  handleBackdropMouseDown(event) {
    this.mouseDownOnBackdrop = event.target === event.currentTarget;
  }

  handleBackdropClick(event) {
    const shouldClose = this.mouseDownOnBackdrop && event.target === event.currentTarget;
    this.mouseDownOnBackdrop = false;
    if (shouldClose) {
      this.props.onClose();
    }
  }

  render() {
    return (
      <div
        className='modal-backdrop'
        onMouseDown={this.handleBackdropMouseDown}
        onClick={this.handleBackdropClick}
      >
        <div
          className={this.props.className ? `modal ${this.props.className}` : 'modal'}
          style={this.props.style || undefined}
          role='dialog'
          aria-modal='true'
          aria-label={this.props.title}
        >
          <div className='modal-header'>
            <div className='modal-title'>{this.props.title}</div>
            <div className='modal-header-actions'>
              {this.props.headerActions}
              <button
                type='button'
                className='modal-close'
                aria-label='Close'
                onClick={this.props.onClose}
              >
                ×
              </button>
            </div>
          </div>
          <div className='modal-body'>
            {this.props.children}
          </div>
        </div>
      </div>
    );
  }
}


Modal.defaultProps = {
  className: '',
  headerActions: null,
  onEscape: null,
  style: null
};

Modal.propTypes = {
  children: node,
  className: string,
  headerActions: node,
  onClose: func.isRequired,
  onEscape: func,
  style: object,
  title: string.isRequired
};
