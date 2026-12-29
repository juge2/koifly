import React from 'react';
import { bool, func, number } from 'prop-types';
import Button from './buttons/button';

require('./bulk-edit.less');


export default function BulkEditToolbar({
  selectedCount,
  isProcessing,
  onSelectAll,
  onClearSelection,
  onEdit,
  onDelete
}) {
  return (
    <div className='bulk-edit-toolbar'>
      <span className='bulk-edit-count'>{selectedCount} selected</span>
      <div className='bulk-edit-actions'>
        <Button
          caption='Select all'
          buttonStyle='secondary'
          isSmall={true}
          isFitContent={true}
          isAllScreens={true}
          isEnabled={!isProcessing}
          onClick={onSelectAll}
        />
        <Button
          caption='Clear'
          buttonStyle='secondary'
          isSmall={true}
          isFitContent={true}
          isAllScreens={true}
          isEnabled={selectedCount > 0 && !isProcessing}
          onClick={onClearSelection}
        />
        <Button
          caption='Edit selected'
          buttonStyle='primary'
          isSmall={true}
          isFitContent={true}
          isAllScreens={true}
          isEnabled={selectedCount > 0 && !isProcessing}
          onClick={onEdit}
        />
        <Button
          caption='Delete selected'
          buttonStyle='warning'
          isSmall={true}
          isFitContent={true}
          isAllScreens={true}
          isEnabled={selectedCount > 0 && !isProcessing}
          onClick={onDelete}
        />
      </div>
    </div>
  );
}


BulkEditToolbar.propTypes = {
  selectedCount: number.isRequired,
  isProcessing: bool,
  onSelectAll: func.isRequired,
  onClearSelection: func.isRequired,
  onEdit: func.isRequired,
  onDelete: func.isRequired
};
