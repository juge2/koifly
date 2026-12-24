import React from 'react';
import { func, node, string } from 'prop-types';

require('./error-boundary.less');


export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
    this.handleRetry = this.handleRetry.bind(this);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false });
    }
  }

  handleRetry() {
    if (this.props.onRetry) {
      this.props.onRetry();
    }
    this.setState({ hasError: false });
  }

  componentDidCatch(error, info) {
    if (process.env.NODE_ENV === 'development') {
      console.error('Unhandled UI error:', error, info); // eslint-disable-line no-console
    }
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className='error-boundary' role='alert'>
          <div className='error-boundary-title'>
            {this.props.title || 'Something went wrong.'}
          </div>
          <div className='error-boundary-message'>
            {this.props.message || 'Please reload the page and try again.'}
          </div>
          <button
            type='button'
            className='error-boundary-button'
            onClick={this.handleRetry}
          >
            Try again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}


ErrorBoundary.defaultProps = {
  children: null,
  message: 'Please reload the page and try again.',
  onRetry: null,
  resetKey: null,
  title: 'Something went wrong.'
};

ErrorBoundary.propTypes = {
  children: node,
  message: string,
  onRetry: func,
  resetKey: string,
  title: string
};
