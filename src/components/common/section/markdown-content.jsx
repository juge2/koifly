import React from 'react';
import { string } from 'prop-types';
import { renderMarkdown } from '../../../utils/markdown';

require('./markdown-content.less');


const MarkdownContent = React.memo(({ text, className }) => {
  const html = renderMarkdown(text);
  if (!html) {
    return null;
  }

  const classes = className ? `markdown-content ${className}` : 'markdown-content';
  return <div className={classes} dangerouslySetInnerHTML={{ __html: html }} />;
});

MarkdownContent.displayName = 'MarkdownContent';


MarkdownContent.defaultProps = {
  className: ''
};

MarkdownContent.propTypes = {
  className: string,
  text: string
};


export default MarkdownContent;
