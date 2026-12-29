/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import BulkEditModal from '../../src/components/common/bulk-edit-modal';


function flushPromises() {
  return new Promise(resolve => setTimeout(resolve, 0));
}


describe('BulkEditModal', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('confirms and sends a bulk delete request', async () => {
    const bulkSave = Sinon.stub(dataService, 'bulkSave').resolves({ affectedCount: 2 });
    const onCompleted = Sinon.spy();
    const { container, getByText } = render(
      <BulkEditModal
        dataType='flight'
        mode='delete'
        selectedRows={[{ id: 1 }, { id: 2 }]}
        onClose={() => {}}
        onCompleted={onCompleted}
      />
    );

    expect(getByText(/Delete 2 flights/)).to.be.ok;
    const deleteButton = Array.from(container.querySelectorAll('input[type="button"]'))
      .find(button => button.value === 'Delete 2');
    fireEvent.click(deleteButton);
    await flushPromises();

    expect(bulkSave.calledOnceWithExactly({
      dataType: 'flight',
      operation: 'delete',
      ids: [1, 2]
    })).to.equal(true);
    expect(onCompleted.calledOnce).to.equal(true);
  });

  it('uses a glider type select and offers manufacturer for gliders', () => {
    const { container } = render(
      <BulkEditModal
        dataType='glider'
        mode='edit'
        selectedRows={[ { id: 8 } ]}
        onClose={() => {}}
        onCompleted={() => {}}
      />
    );

    const fieldSelect = container.querySelector('#bulk-edit-field');
    fireEvent.change(fieldSelect, { target: { value: 'gliderType' } });
    const typeOptions = Array.from(container.querySelectorAll('.bulk-edit-field select')[1].options)
      .map(option => option.value);
    expect(typeOptions).to.deep.equal(['Paraglider', 'Hang glider']);

    fireEvent.change(fieldSelect, { target: { value: 'manufacturer' } });
    expect(container.querySelector('.bulk-edit-field input')).to.be.ok;
  });

  it('sends a bulk update for the selected field', async () => {
    const bulkSave = Sinon.stub(dataService, 'bulkSave').resolves({ affectedCount: 1 });
    const { container } = render(
      <BulkEditModal
        dataType='site'
        mode='edit'
        selectedRows={[ { id: 3 } ]}
        onClose={() => {}}
        onCompleted={() => {}}
      />
    );

    const fieldSelect = container.querySelector('#bulk-edit-field');
    fireEvent.change(fieldSelect, { target: { value: 'location' } });
    const locationInput = container.querySelector('.bulk-edit-field:nth-of-type(2) input');
    fireEvent.change(locationInput, { target: { value: 'North ridge' } });
    const applyButton = Array.from(container.querySelectorAll('input[type="button"]'))
      .find(button => button.value === 'Apply to 1');
    fireEvent.click(applyButton);
    await flushPromises();

    expect(bulkSave.calledOnceWithExactly({
      dataType: 'site',
      operation: 'update',
      ids: [ 3 ],
      changes: { field: 'location', value: 'North ridge' }
    })).to.equal(true);
  });
});
