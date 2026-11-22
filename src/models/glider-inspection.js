import BaseModel from './base-model';
import dataService from '../services/data-service';


let GliderInspectionModel = {
  keys: {
    single: 'gliderInspection',
    plural: 'gliderInspections'
  },

  formValidationConfig: {
    date: {
      isRequired: true,
      method: 'date',
      rules: {
        field: 'Inspection date'
      }
    },
    company: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 100,
        field: 'Inspection company'
      }
    },
    notes: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 10000,
        field: 'Inspection notes'
      }
    }
  },

  /**
   * @param {number|string} gliderId
   * @returns {Object[]} - visible inspections, newest first
   */
  getInspectionsForGlider(gliderId) {
    const storeContent = this.getStoreContent();

    if (!storeContent || storeContent.error) {
      return [];
    }

    return Object.values(storeContent)
      .filter(inspection => inspection.see !== false && inspection.gliderId === gliderId)
      .sort((a, b) => {
        if (a.date === b.date) {
          return b.id - a.id;
        }
        return a.date < b.date ? 1 : -1;
      });
  },

  /**
   * Fills empty fields and returns only values sent to the server.
   * @param {object} inspection
   * @returns {object}
   */
  getDataForServer(inspection) {
    inspection = this.setDefaultValues(inspection);

    return {
      id: inspection.id,
      gliderId: inspection.gliderId,
      date: inspection.date,
      company: inspection.company,
      notes: inspection.notes
    };
  },

  /**
   * Deletes an inspection while sending its glider id for permission checking.
   * @param {object} inspection
   * @returns {Promise}
   */
  deleteItem(inspection) {
    return dataService.saveData({
      id: inspection.id,
      gliderId: inspection.gliderId,
      see: false
    }, this.getModelKey());
  }
};


GliderInspectionModel = Object.assign({}, BaseModel, GliderInspectionModel);
export default GliderInspectionModel;
