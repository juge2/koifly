import React from 'react';
import { bool, func } from 'prop-types';

require('./bulk-edit.less');


export default function BulkEditToggleButton({ isActive, isEnabled, onClick }) {
  return (
    <button
      type='button'
      className='button x-secondary x-content-width bulk-edit-toggle-button'
      disabled={!isEnabled}
      onClick={onClick}
    >
      {isActive ? 'Cancel' : (
        <React.Fragment>
          <span>Bulk</span>
          <span>edit</span>
        </React.Fragment>
      )}
    </button>
  );
}


BulkEditToggleButton.propTypes = {
  isActive: bool,
  isEnabled: bool,
  onClick: func.isRequired
};
