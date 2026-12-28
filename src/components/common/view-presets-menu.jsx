import React from 'react';
import { arrayOf, func, shape, string } from 'prop-types';

require('./view-presets-menu.less');


export default class ViewPresetsMenu extends React.Component {
  constructor() {
    super();
    this.state = { open: false, name: '', align: 'right', dropdownMaxWidth: 360 };
    this.wrapperRef = React.createRef();
    this.handleClickOutside = this.handleClickOutside.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleSave = this.handleSave.bind(this);
    this.handleApply = this.handleApply.bind(this);
    this.handleUpdate = this.handleUpdate.bind(this);
    this.handleDelete = this.handleDelete.bind(this);
    this.toggleOpen = this.toggleOpen.bind(this);
    this.close = this.close.bind(this);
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

  getDropdownPlacement() {
    if (!this.wrapperRef.current || typeof window === 'undefined') {
      return { align: 'right', maxWidth: 360 };
    }
    const viewportWidth = window.innerWidth ||
      (document.documentElement && document.documentElement.clientWidth) || 1024;
    const rect = this.wrapperRef.current.getBoundingClientRect();
    const margin = 8;
    const minWidth = Math.min(250, viewportWidth - margin * 2);
    const maxWidthLimit = Math.min(360, viewportWidth - margin * 2);
    const spaceLeft = rect.left - margin;
    const spaceRight = viewportWidth - rect.right - margin;
    let align = 'right';
    if (spaceLeft < minWidth && spaceRight > spaceLeft) {
      align = 'left';
    } else if (spaceRight < minWidth && spaceLeft > spaceRight) {
      align = 'right';
    }
    const available = align === 'left'
      ? viewportWidth - rect.left - margin
      : rect.right - margin;
    return {
      align,
      maxWidth: Math.max(120, Math.min(maxWidthLimit, available))
    };
  }

  toggleOpen(e) {
    e.stopPropagation();
    this.setState(prev => {
      if (prev.open) {
        return { open: false, name: '' };
      }
      const placement = this.getDropdownPlacement();
      return {
        open: true,
        name: '',
        align: placement.align,
        dropdownMaxWidth: placement.maxWidth
      };
    });
  }

  close() {
    this.setState({ open: false, name: '' });
  }

  render() {
    const { presets = [], activePresetId } = this.props;

    return (
      <span className='view-presets' ref={this.wrapperRef}>
        <button
          type='button'
          className='view-presets-button'
          aria-haspopup='true'
          aria-expanded={this.state.open}
          onClick={this.toggleOpen}
        >
          Views
          <span className='view-presets-caret'>{this.state.open ? '\u25b2' : '\u25bc'}</span>
        </button>
        {this.state.open && (
          <div
            className={'view-presets-dropdown x-align-' + this.state.align}
            style={{
              minWidth: Math.min(250, this.state.dropdownMaxWidth),
              maxWidth: this.state.dropdownMaxWidth
            }}
            onClick={e => e.stopPropagation()}
          >
            {presets.length === 0 ? (
              <div className='view-presets-empty'>No saved views</div>
            ) : presets.map(preset => {
              const active = preset.id === activePresetId;
              return (
                <div
                  key={preset.id}
                  className={'view-presets-row' + (active ? ' x-active' : '')}
                >
                  <button
                    type='button'
                    className='view-presets-apply'
                    aria-pressed={active}
                    title={`Apply ${preset.name}`}
                    onClick={e => this.handleApply(e, preset.id)}
                  >
                    {preset.name}
                  </button>
                  <button
                    type='button'
                    className='view-presets-update'
                    title={`Update ${preset.name} with current view`}
                    aria-label={`Update ${preset.name} with current view`}
                    onClick={e => this.handleUpdate(e, preset.id)}
                  >
                    Update
                  </button>
                  <button
                    type='button'
                    className='view-presets-delete'
                    title={`Delete ${preset.name}`}
                    aria-label={`Delete ${preset.name}`}
                    onClick={e => this.handleDelete(e, preset.id)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <div className='view-presets-save'>
              <input
                type='text'
                className='view-presets-name'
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
                className='view-presets-save-button'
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


ViewPresetsMenu.propTypes = {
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
