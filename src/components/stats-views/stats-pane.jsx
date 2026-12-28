import React from 'react';
import { arrayOf, func, node, shape, string } from 'prop-types';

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
    const {
      paneId,
      title,
      aggregation,
      aggregationOptions,
      onAggregationChange,
      onRemove,
      summary
    } = this.props;
    const options = aggregationOptions || [];

    return (
      <div className='stats-pane'>
        <div className='stats-pane-header'>
          <span className='stats-pane-drag-handle' title='Drag to move'>
            <span className='stats-pane-grip' aria-hidden='true'>{'\u22ee\u22ee'}</span>
            <span className='stats-pane-title'>{title}</span>
          </span>
          <span className='stats-pane-header-actions'>
            {options.length > 1 && (
              <select
                className='stats-pane-aggregation'
                value={aggregation}
                aria-label={`${title} aggregation`}
                title='Chart aggregation'
                onClick={e => e.stopPropagation()}
                onChange={e => {
                  e.stopPropagation();
                  if (onAggregationChange) {
                    onAggregationChange(paneId, e.target.value);
                  }
                }}
              >
                {options.map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            )}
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
          </span>
        </div>
        <div className='stats-pane-body' ref={this.bodyRef}>
          {this.props.children}
        </div>
        {summary && (
          <div className='stats-pane-summary'>
            {summary}
          </div>
        )}
      </div>
    );
  }
}


StatsPane.defaultProps = {
  aggregationOptions: []
};

StatsPane.propTypes = {
  paneId: string.isRequired,
  title: string.isRequired,
  aggregation: string,
  aggregationOptions: arrayOf(shape({
    value: string.isRequired,
    label: string.isRequired
  })),
  onAggregationChange: func,
  onRemove: func,
  onResize: func,
  summary: node,
  children: node
};
