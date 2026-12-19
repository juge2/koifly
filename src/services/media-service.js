import ajaxService from './ajax-service';
import { getMimeTypeForFile } from '../utils/media';


const mediaService = {
  fetchFlightMedia(flightId) {
    return ajaxService.get(`/api/flights/${encodeURIComponent(flightId)}/media`);
  },

  fetchQuota() {
    return ajaxService.get('/api/media/quota');
  },

  uploadFile(flightId, file, options = {}) {
    const mimeType = getMimeTypeForFile(file);
    const queryParams = {
      fileName: file.name || 'upload',
      mimeType
    };
    if (options.title) {
      queryParams.title = options.title;
    }
    return ajaxService.upload(`/api/flights/${encodeURIComponent(flightId)}/media`, {
      file,
      mimeType,
      queryParams,
      onProgress: options.onProgress
    });
  },

  addExternalMedia(flightId, data) {
    return ajaxService.post(`/api/flights/${encodeURIComponent(flightId)}/media/external`, data);
  },

  extractExternalMetadata(externalUrl) {
    return ajaxService.post('/api/media/external/metadata', { externalUrl });
  },

  updateMedia(mediaId, data) {
    return ajaxService.patch(`/api/media/${encodeURIComponent(mediaId)}`, data);
  },

  deleteMedia(mediaId) {
    return ajaxService.delete(`/api/media/${encodeURIComponent(mediaId)}`, {});
  }
};


export default mediaService;
