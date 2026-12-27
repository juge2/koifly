import React from 'react';
import { func, node, string } from 'prop-types';

require('./stats-pane.less');


export default class StatsPane extends React.Component {
  constructor(props) {
    super(props);
    this.bodyRef = React.createRef();
    this.resizeObserver = null;
    this.handleWindowResize = this.handleWindowResize.bind(this);
  }

  componentDidMount() {
    if (typeof ResizeObserver === 'function' && this.bodyRef.current) {
      this.resizeObserver = new ResizeObserver(() => this.notifyResize());
      this.resizeObserver.observe(this.bodyRef.current);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleWindowResize);
    }
  }

  componentWillUnmount() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    } else if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleWindowResize);
    }
  }

  handleWindowResize() {
    this.notifyResize();
  }

  notifyResize() {
    if (this.props.onResize) {
      this.props.onResize();
    }
  }

  render() {
    const { paneId, title, onRemove } = this.props;

    return (
      <div className='stats-pane'>
        <div className='stats-pane-header'>
          <span className='stats-pane-drag-handle' title='Drag to move'>
            <span className='stats-pane-grip' aria-hidden='true'>{'\u22ee\u22ee'}</span>
            <span className='stats-pane-title'>{title}</span>
          </span>
          {onRemove && (
            <button
              type='button'
              className='stats-pane-remove'
              aria-label={`Remove ${title} pane`}
              title={`Remove ${title} pane`}
              onClick={e => {
                e.stopPropagation();
                onRemove(paneId);
              }}
            >
              ×
            </button>
          )}
        </div>
        <div className='stats-pane-body' ref={this.bodyRef}>
          {this.props.children}
        </div>
      </div>
    );
  }
}


StatsPane.propTypes = {
  paneId: string.isRequired,
  title: string.isRequired,
  onRemove: func,
  onResize: func,
  children: node
};
