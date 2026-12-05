import React from 'react';
import { arrayOf, string } from 'prop-types';
import { normalizeTags } from '../../../utils/tags';

require('./tags-value.less');


export default function TagsValue({ tags }) {
  const normalized = normalizeTags(tags);

  if (!normalized.length) {
    return '—';
  }

  return (
    <span className='tags-value'>
      {normalized.map(tag => (
        <span key={tag.toLowerCase()} className='tags-value-chip'>{tag}</span>
      ))}
    </span>
  );
}


TagsValue.propTypes = {
  tags: arrayOf(string)
};
