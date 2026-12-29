import React from 'react';
import { number, string } from 'prop-types';


export default function ListCount({ shown, total, singularLabel, pluralLabel }) {
  const label = total === 1 ? singularLabel : pluralLabel;
  const isFiltered = shown !== total;

  return (
    <span className='flight-count'>
      {isFiltered
        ? [
          <span key='shown' className='flight-count-shown'>{shown}</span>,
          <span key='of' className='flight-count-of'> of </span>
        ]
        : null}
      <span className='flight-count-total'>{total}</span>
      <span className='flight-count-label'> {label}</span>
    </span>
  );
}


ListCount.propTypes = {
  shown: number.isRequired,
  total: number.isRequired,
  singularLabel: string.isRequired,
  pluralLabel: string.isRequired
};
