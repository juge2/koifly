import errorTypes from '../errors/error-types';
import KoiflyError from '../errors/error';
import dataServiceConstants from '../constants/data-service-constants';


function parseResponseText(text) {
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    return null;
  }
}


function errorFromResponse(status, responseText) {
  const serverResponse = parseResponseText(responseText);

  if (status === 401) {
    return new KoiflyError(errorTypes.AUTHENTICATION_ERROR);
  }
  if (status === 413) {
    const error = new KoiflyError(errorTypes.FILE_TOO_LARGE);
    error.statusCode = status;
    return error;
  }
  if (serverResponse && serverResponse.error && typeof serverResponse.error === 'object' &&
    serverResponse.error.type
  ) {
    const error = new KoiflyError(
      serverResponse.error.type,
      serverResponse.error.message,
      serverResponse.error.errors
    );
    error.statusCode = status;
    return error;
  }
  if (serverResponse && serverResponse.error && typeof serverResponse.error === 'string') {
    const error = new KoiflyError(errorTypes.DB_READ_ERROR, serverResponse.message || serverResponse.error);
    error.statusCode = status;
    return error;
  }

  const error = new KoiflyError(
    status >= 500 ? errorTypes.DB_READ_ERROR : errorTypes.DB_WRITE_ERROR
  );
  error.statusCode = status;
  if (status >= 500) {
    error.retryable = true;
  }
  return error;
}


function networkError() {
  const error = new KoiflyError(errorTypes.AJAX_NETWORK_ERROR);
  error.retryable = true;
  return error;
}


const ajaxService = {

  /**
   * Sends Ajax requests to the server,
   *
   * @private
   *
   * @param {object} options
   *   @param {string} options.url
   *   @param {string} options.method - get, post, patch or delete
   *   @param {object} [options.queryParams] - for get requests
   *   @param {object} [options.data] - for write requests
   *   @param {object} [options.isThirdPartyRequest] - whether to include csrf token or not
   *
   * @param {boolean} [isRetry] - is used to prevent csrf attacks,
   * each request to server shall have csrf cookie which value is send to the server along with the request
   * server compare the value received with the request and the cookie value
   * if they don't match it reset cookie (in case it was expired) and 'asks' front end to repeat request
   *
   * @returns {Promise} - resolved with server respond or rejected with  server error
   */
  send(options, isRetry) {
    let url = options.url;
    let data = options.data;
    const csrfCookie = this.getCsrfCookie();

    if (options.method === 'get') {
      // Make valid query string from params object
      // Add csrf token to prevent csrf attack to the server
      const queryParams = options.isThirdPartyRequest
        ? options.queryParams
        : Object.assign({}, options.queryParams, { csrf: csrfCookie });
      url = url + '?' + this.buildQuery(queryParams);
    }

    if (options.method !== 'get') {
      // Add csrf token to prevent csrf attack to the server
      data = Object.assign({}, data || {}, { csrf: csrfCookie });
    }

    return new Promise((resolve, reject) => {
      const ajaxRequest = new XMLHttpRequest();
      ajaxRequest.timeout = options.timeout !== undefined
        ? options.timeout
        : dataServiceConstants.TIMEOUT;

      // If we got response from the server
      ajaxRequest.addEventListener('load', () => {
        if (ajaxRequest.status >= 400 && ajaxRequest.status < 600) {
          reject(errorFromResponse(ajaxRequest.status, ajaxRequest.responseText));
          return;
        }

        const serverResponse = parseResponseText(ajaxRequest.responseText);
        if (!serverResponse) {
          reject(errorFromResponse(ajaxRequest.status, ajaxRequest.responseText));
          return;
        }

        if (!serverResponse.error) {
          resolve(serverResponse);
          return;
        }

        if (serverResponse.error.type === errorTypes.INVALID_CSRF_TOKEN) {
          if (isRetry) {
            reject(new KoiflyError(errorTypes.DB_READ_ERROR));
          } else {
            ajaxService
              .send(options, true)
              .then(resolve)
              .catch(reject);
          }
          return;
        }

        reject(new KoiflyError(
          serverResponse.error.type,
          serverResponse.error.message,
          serverResponse.error.errors
        ));
      });

      // If request failed
      ajaxRequest.addEventListener('error', () => {
        reject(networkError());
      });
      ajaxRequest.addEventListener('timeout', () => {
        reject(networkError());
      });

      // Open and send request
      ajaxRequest.open(options.method.toUpperCase(), url);

      if (options.method !== 'get') {
        ajaxRequest.setRequestHeader('Content-Type', 'application/json');
      }

      ajaxRequest.send(data ? JSON.stringify(data) : null);
    });
  },


  /**
   * Uploads a file as a raw request body with progress events and CSRF retry.
   * @param {string} url
   * @param {object} options
   * @param {File|Blob} options.file
   * @param {object} [options.queryParams]
   * @param {string} [options.mimeType]
   * @param {function} [options.onProgress] - called with { loaded, total, percent }
   * @param {number} [options.timeout]
   * @param {boolean} [isRetry]
   * @returns {Promise}
   */
  upload(url, options = {}, isRetry = false) {
    const csrfCookie = this.getCsrfCookie();
    const requestUrl = url + '?' + this.buildQuery(Object.assign(
      {},
      options.queryParams,
      { csrf: csrfCookie }
    ));

    return new Promise((resolve, reject) => {
      const ajaxRequest = new XMLHttpRequest();
      ajaxRequest.open('POST', requestUrl);
      ajaxRequest.timeout = options.timeout !== undefined ? options.timeout : 0;
      ajaxRequest.setRequestHeader(
        'Content-Type',
        options.mimeType || (options.file && options.file.type) || 'application/octet-stream'
      );

      if (ajaxRequest.upload && options.onProgress) {
        ajaxRequest.upload.addEventListener('progress', event => {
          const total = event.lengthComputable && event.total
            ? event.total
            : (options.file && options.file.size) || 0;
          const percent = total ? Math.min(100, Math.round((event.loaded / total) * 100)) : 0;
          options.onProgress({ loaded: event.loaded, total, percent });
        });
      }

      ajaxRequest.addEventListener('load', () => {
        if (ajaxRequest.status >= 400 && ajaxRequest.status < 600) {
          reject(errorFromResponse(ajaxRequest.status, ajaxRequest.responseText));
          return;
        }

        const serverResponse = parseResponseText(ajaxRequest.responseText);
        if (!serverResponse) {
          reject(errorFromResponse(ajaxRequest.status, ajaxRequest.responseText));
          return;
        }

        if (!serverResponse.error) {
          resolve(serverResponse);
          return;
        }

        if (serverResponse.error.type === errorTypes.INVALID_CSRF_TOKEN) {
          if (isRetry) {
            reject(new KoiflyError(errorTypes.DB_READ_ERROR));
          } else {
            ajaxService
              .upload(url, options, true)
              .then(resolve)
              .catch(reject);
          }
          return;
        }

        reject(new KoiflyError(
          serverResponse.error.type,
          serverResponse.error.message,
          serverResponse.error.errors
        ));
      });

      ajaxRequest.addEventListener('error', () => {
        reject(networkError());
      });
      ajaxRequest.addEventListener('timeout', () => {
        reject(networkError());
      });

      ajaxRequest.send(options.file);
    });
  },


  /**
   * @param {string} url
   * @param {Object} [queryParams]
   * @param {Boolean} [isThirdPartyRequest]
   * @returns {Promise} - resolved with server respond or rejected with  server error
   */
  get(url, queryParams, isThirdPartyRequest = false, timeout) {
    return this.send({
      url: url,
      method: 'get',
      queryParams: queryParams,
      isThirdPartyRequest: isThirdPartyRequest,
      timeout: timeout
    });
  },


  /**
   * @param {string} url
   * @param {Object} [data]
   * @returns {Promise} - resolved with server respond or rejected with  server error
   */
  post(url, data = {}, timeout) {
    return this.send({ url: url, method: 'post', data: data, timeout: timeout });
  },


  patch(url, data = {}, timeout) {
    return this.send({ url: url, method: 'patch', data: data, timeout: timeout });
  },


  delete(url, data = {}, timeout) {
    return this.send({ url: url, method: 'delete', data: data, timeout: timeout });
  },


  /**
   * @private
   * @param {object} queryParams
   * @returns {string} - valid url query
   */
  buildQuery(queryParams) {
    return Object
      .keys(queryParams)
      .map(key => {
        const queryValue = queryParams[key];
        const queryValueString = typeof queryValue === 'string' ? queryValue : JSON.stringify(queryValue);
        return encodeURIComponent(key) + '=' + encodeURIComponent(queryValueString);
      })
      .join('&');
  },


  /**
   * Idea from:
   * http://stackoverflow.com/questions/10730362/get-cookie-by-name
   *
   * @private
   * @returns {string|null} - csrf token or null if there is no such
   */
  getCsrfCookie() {
    // Prepend '; ' to cookie string
    // so as to have '; name=value; name=value;'
    // in this case we are sure that 'csrf' is a full cookie name
    const value = '; ' + document.cookie;

    // divide cookie string into two parts,
    // where the second one starts with the csrf cookie value
    const parts = value.split('; csrf=');

    // If there is a cookie with 'csrf' name
    if (parts.length === 2) {
      // Take the second part of cookie string (with the value we need)
      // then take everything before ';'
      return parts.pop().split(';')[0];
    }

    return null;
  }
};


export default ajaxService;
