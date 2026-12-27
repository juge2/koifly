import React from 'react';
import { arrayOf, func, shape, string } from 'prop-types';

require('./flight-list-presets-menu.less');


export default class FlightListPresetsMenu extends React.Component {
  constructor() {
    super();
    this.state = { open: false, name: '' };
    this.wrapperRef = React.createRef();
    this.handleClickOutside = this.handleClickOutside.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.toggleOpen = this.toggleOpen.bind(this);
    this.close = this.close.bind(this);
    this.handleSave = this.handleSave.bind(this);
    this.handleApply = this.handleApply.bind(this);
    this.handleUpdate = this.handleUpdate.bind(this);
    this.handleDelete = this.handleDelete.bind(this);
  }

  componentDidMount() {
    document.addEventListener('mousedown', this.handleClickOutside);
    document.addEventListener('touchstart', this.handleClickOutside);
    document.addEventListener('keydown', this.handleKeyDown);
  }

  componentWillUnmount() {
    document.removeEventListener('mousedown', this.handleClickOutside);
    document.removeEventListener('touchstart', this.handleClickOutside);
    document.removeEventListener('keydown', this.handleKeyDown);
  }

  handleClickOutside(e) {
    if (this.state.open && this.wrapperRef.current && !this.wrapperRef.current.contains(e.target)) {
      this.setState({ open: false, name: '' });
    }
  }

  handleKeyDown(e) {
    if (e.key === 'Escape' && this.state.open) {
      this.setState({ open: false, name: '' });
    }
  }

  handleSave(e) {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    if (e && e.stopPropagation) {
      e.stopPropagation();
    }
    this.props.onSave(this.state.name.trim());
    this.close();
  }

  handleApply(e, presetId) {
    e.stopPropagation();
    this.props.onApply(presetId);
    this.close();
  }

  handleUpdate(e, presetId) {
    e.stopPropagation();
    this.props.onUpdate(presetId);
    this.close();
  }

  handleDelete(e, presetId) {
    e.stopPropagation();
    this.props.onDelete(presetId);
    this.close();
  }

  toggleOpen(e) {
    e.stopPropagation();
    this.setState(prev => ({ open: !prev.open, name: '' }));
  }

  close() {
    this.setState({ open: false, name: '' });
  }

  render() {
    const { presets = [], activePresetId } = this.props;

    return (
      <span className='flight-list-presets' ref={this.wrapperRef}>
        <button
          type='button'
          className='flight-list-presets-button'
          aria-haspopup='true'
          aria-expanded={this.state.open}
          onClick={this.toggleOpen}
        >
          Views
          <span className='flight-list-presets-caret'>{this.state.open ? '\u25b2' : '\u25bc'}</span>
        </button>
        {this.state.open && (
          <div className='flight-list-presets-dropdown' onClick={e => e.stopPropagation()}>
            {presets.length === 0 ? (
              <div className='flight-list-presets-empty'>No saved views</div>
            ) : presets.map(preset => {
              const active = preset.id === activePresetId;
              return (
                <div
                  key={preset.id}
                  className={'flight-list-presets-row' + (active ? ' x-active' : '')}
                >
                  <button
                    type='button'
                    className='flight-list-presets-apply'
                    aria-pressed={active}
                    title={`Apply ${preset.name}`}
                    onClick={e => this.handleApply(e, preset.id)}
                  >
                    {preset.name}
                  </button>
                  <button
                    type='button'
                    className='flight-list-presets-update'
                    title={`Update ${preset.name} with current view`}
                    aria-label={`Update ${preset.name} with current view`}
                    onClick={e => this.handleUpdate(e, preset.id)}
                  >
                    Update
                  </button>
                  <button
                    type='button'
                    className='flight-list-presets-delete'
                    title={`Delete ${preset.name}`}
                    aria-label={`Delete ${preset.name}`}
                    onClick={e => this.handleDelete(e, preset.id)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <div className='flight-list-presets-save'>
              <input
                type='text'
                className='flight-list-presets-name'
                value={this.state.name}
                placeholder='View name (optional)'
                aria-label='Preset name'
                onChange={e => this.setState({ name: e.target.value })}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    this.handleSave(e);
                  }
                }}
              />
              <button
                type='button'
                className='flight-list-presets-save-button'
                onClick={this.handleSave}
              >
                Save current view
              </button>
            </div>
          </div>
        )}
      </span>
    );
  }
}


FlightListPresetsMenu.propTypes = {
  presets: arrayOf(shape({
    id: string.isRequired,
    name: string.isRequired
  })),
  activePresetId: string,
  onApply: func.isRequired,
  onSave: func.isRequired,
  onUpdate: func.isRequired,
  onDelete: func.isRequired
};
