import pubSub from '../../utils/pubsub';

class StatsViewStore {
  constructor() {
    this._state = {
      selectedFlightIds: []
    };

    this._events = {
      STATS_VIEW_STORE_UPDATED: 'STATS_VIEW_STORE_UPDATED'
    };
  }

  get events() {
    return Object.assign({}, this._events);
  }

  get selectedFlightIds() {
    return this._state.selectedFlightIds;
  }

  updateState(newValues) {
    this._state = Object.assign(this._state, newValues);
    pubSub.emit(this._events.STATS_VIEW_STORE_UPDATED);
  }
}

export default new StatsViewStore();
