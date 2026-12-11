import React from 'react';
import { bool, func, string } from 'prop-types';


/**
 * Icon button used by the map overlay widgets.
 */
export default function MapIconButton({ icon, title, isPressed, onClick }) {
  return (
    <button
      className='map-widget-button'
      type='button'
      aria-label={title}
      title={title}
      aria-pressed={isPressed}
      onClick={onClick}
    >
      <img src={icon} alt=''/>
    </button>
  );
}


MapIconButton.defaultProps = {
  isPressed: undefined
};

MapIconButton.propTypes = {
  icon: string.isRequired,
  isPressed: bool,
  onClick: func.isRequired,
  title: string.isRequired
};
