import React from 'react';
import { arrayOf, func, string } from 'prop-types';
import Label from '../section/label';
import ValidationError from '../section/validation-error';
import { MAX_TAG_LENGTH, normalizeTags } from '../../../utils/tags';
import { matchesSearch } from '../../../utils/search';

require('./tags-input.less');

const MAX_SUGGESTIONS = 8;


export default class TagsInput extends React.Component {
  constructor() {
    super();
    this.state = {
      inputValue: '',
      isFocused: false
    };

    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleFocus = this.handleFocus.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.addTags = this.addTags.bind(this);
    this.addSuggestion = this.addSuggestion.bind(this);
    this.removeTag = this.removeTag.bind(this);
  }

  handleInputChange(event) {
    this.setState({ inputValue: event.target.value, isFocused: true });
  }

  handleKeyDown(event) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addTags(this.state.inputValue);
      return;
    }

    if (event.key === 'Backspace' && this.state.inputValue === '') {
      const tags = this.getTags();
      if (tags.length) {
        this.removeTag(tags.length - 1);
      }
      return;
    }

    if (event.key === 'Escape') {
      this.setState({ inputValue: '', isFocused: false });
    }
  }

  handleFocus(event) {
    this.setState({ isFocused: true });
    if (this.props.onFocus) {
      this.props.onFocus(event);
    }
  }

  handleBlur(event) {
    this.setState({ isFocused: false });
    if (this.props.onBlur) {
      this.props.onBlur(event);
    }
  }

  addTags(value) {
    const nextTags = normalizeTags(this.getTags().concat(normalizeTags(value)));
    this.setState({ inputValue: '' });
    this.props.onChange(this.props.inputName, nextTags);
  }

  addSuggestion(tag) {
    this.addTags(tag);
  }

  removeTag(index) {
    const nextTags = this.getTags().slice();
    nextTags.splice(index, 1);
    this.props.onChange(this.props.inputName, nextTags);
  }

  getTags() {
    return normalizeTags(this.props.tags);
  }

  getSuggestions() {
    const selected = this.getTags().map(tag => tag.toLowerCase());
    const query = this.state.inputValue;

    return (this.props.suggestions || [])
      .filter(tag => selected.indexOf(tag.toLowerCase()) === -1)
      .filter(tag => matchesSearch(tag, query))
      .slice(0, MAX_SUGGESTIONS);
  }

  renderTags() {
    return this.getTags().map((tag, index) => (
      <span key={tag.toLowerCase()} className='tags-input-chip'>
        <span className='tags-input-chip-label'>{tag}</span>
        <button
          type='button'
          className='tags-input-chip-remove'
          aria-label={`Remove tag ${tag}`}
          onClick={() => this.removeTag(index)}
        >
          ×
        </button>
      </span>
    ));
  }

  renderSuggestions() {
    if (!this.state.isFocused) {
      return null;
    }

    const suggestions = this.getSuggestions();
    if (!suggestions.length) {
      return null;
    }

    return (
      <div className='tags-input-suggestions'>
        {suggestions.map(tag => (
          <button
            key={tag.toLowerCase()}
            type='button'
            className='tags-input-suggestion'
            onMouseDown={event => event.preventDefault()}
            onClick={() => this.addSuggestion(tag)}
          >
            {tag}
          </button>
        ))}
      </div>
    );
  }

  render() {
    return (
      <div>
        {!!this.props.errorMessage && (
          <ValidationError message={this.props.errorMessage}/>
        )}

        <Label>
          {this.props.labelText}
        </Label>

        <div className={'tags-input' + (this.props.errorMessage ? ' x-error' : '')}>
          <div className='tags-input-field'>
            {this.renderTags()}
            <input
              type='text'
              className='tags-input-control'
              value={this.state.inputValue}
              placeholder={this.getTags().length ? '' : 'Add tags…'}
              maxLength={MAX_TAG_LENGTH * 4}
              onChange={this.handleInputChange}
              onKeyDown={this.handleKeyDown}
              onFocus={this.handleFocus}
              onClick={() => this.setState({ isFocused: true })}
              onBlur={this.handleBlur}
            />
          </div>
          {this.renderSuggestions()}
        </div>
      </div>
    );
  }
}


TagsInput.defaultProps = {
  inputName: 'tags'
};

TagsInput.propTypes = {
  tags: arrayOf(string),
  suggestions: arrayOf(string),
  labelText: string,
  inputName: string,
  errorMessage: string,
  onChange: func.isRequired,
  onFocus: func,
  onBlur: func
};
