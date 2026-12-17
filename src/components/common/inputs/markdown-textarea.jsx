import React from 'react';
import { func, number, string } from 'prop-types';
import { applyMarkdownFormat } from '../../../utils/markdown-format';

require('./markdown-textarea.less');


const FORMAT_BUTTONS = [
  { format: 'bold', label: 'B', title: 'Bold' },
  { format: 'italic', label: 'I', title: 'Italic' },
  { format: 'heading', label: 'H2', title: 'Heading' },
  { format: 'link', label: 'Link', title: 'Link' },
  { format: 'bulletList', label: '• List', title: 'Bulleted list' },
  { format: 'numberedList', label: '1. List', title: 'Numbered list' },
  { format: 'quote', label: 'Quote', title: 'Quote' },
  { format: 'code', label: 'Code', title: 'Code' }
];


export default class MarkdownTextarea extends React.Component {
  constructor() {
    super();
    this.textarea = null;
    this.pendingSelection = null;
    this.setTextareaRef = this.setTextareaRef.bind(this);
    this.handleFormatClick = this.handleFormatClick.bind(this);
    this.preventDefault = this.preventDefault.bind(this);
  }

  componentDidUpdate() {
    if (this.pendingSelection && this.textarea) {
      const selection = this.pendingSelection;
      this.pendingSelection = null;
      this.textarea.focus();
      this.textarea.setSelectionRange(selection.start, selection.end);
    }
  }

  handleFormatClick(format) {
    const value = this.props.value || '';
    const start = this.textarea ? this.textarea.selectionStart : value.length;
    const end = this.textarea ? this.textarea.selectionEnd : start;
    const result = applyMarkdownFormat(value, start, end, format);
    this.pendingSelection = {
      start: result.selectionStart,
      end: result.selectionEnd
    };
    this.props.onChange(result.text);
  }

  setTextareaRef(element) {
    this.textarea = element;
  }

  preventDefault(event) {
    // Keep the textarea selection while clicking a toolbar button.
    event.preventDefault();
  }

  render() {
    const {
      className: wrapperClassName,
      id,
      maxLength,
      onBlur,
      onFocus,
      placeholder,
      textareaClassName,
      value
    } = this.props;
    const className = wrapperClassName
      ? `markdown-textarea ${wrapperClassName}`
      : 'markdown-textarea';
    const textareaClasses = textareaClassName || null;

    return (
      <div className={className}>
        <div
          className='markdown-toolbar'
          role='toolbar'
          aria-label='Markdown formatting'
        >
          {FORMAT_BUTTONS.map(button => (
            <button
              key={button.format}
              type='button'
              className='markdown-toolbar-button'
              title={button.title}
              aria-label={button.title}
              onMouseDown={this.preventDefault}
              onClick={() => this.handleFormatClick(button.format)}
            >
              {button.label}
            </button>
          ))}
        </div>
        <textarea
          id={id}
          ref={this.setTextareaRef}
          className={textareaClasses}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={event => this.props.onChange(event.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
        />
      </div>
    );
  }
}


MarkdownTextarea.defaultProps = {
  className: '',
  id: null,
  maxLength: null,
  onBlur: null,
  onFocus: null,
  placeholder: '',
  textareaClassName: ''
};

MarkdownTextarea.propTypes = {
  className: string,
  id: string,
  maxLength: number,
  onBlur: func,
  onChange: func.isRequired,
  onFocus: func,
  placeholder: string,
  textareaClassName: string,
  value: string
};
