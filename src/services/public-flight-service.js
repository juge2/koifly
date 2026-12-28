import ajaxService from './ajax-service';


const publicFlightService = {
  fetchFlight(flightId) {
    return ajaxService.get(`/api/flights/${encodeURIComponent(flightId)}`);
  }
};


export default publicFlightService;
