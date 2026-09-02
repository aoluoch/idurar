import * as actionTypes from './types';

const INITIAL_STATE = {
  current: {},
  isLoggedIn: false,
  isLoading: false,
  isSuccess: false,
  isReady: false,
};

const authReducer = (state = INITIAL_STATE, action) => {
  switch (action.type) {
    case actionTypes.RESTORE_LOADING:
      return {
        ...INITIAL_STATE,
        isLoading: true,
        isReady: false,
      };
    case actionTypes.RESTORE_FAILED:
      return {
        ...INITIAL_STATE,
        isReady: true,
      };
    case actionTypes.REQUEST_LOADING:
      return {
        ...state,
        isLoading: true,
        isSuccess: false,
      };
    case actionTypes.REQUEST_FAILED:
      return {
        ...state,
        current: {},
        isLoggedIn: false,
        isLoading: false,
        isSuccess: false,
        isReady: true,
      };

    case actionTypes.REQUEST_SUCCESS:
      return {
        current: action.payload,
        isLoggedIn: true,
        isLoading: false,
        isSuccess: true,
        isReady: true,
      };

    case actionTypes.REGISTER_SUCCESS:
      return {
        current: null,
        isLoggedIn: false,
        isLoading: false,
        isSuccess: true,
        isReady: true,
      };
    case actionTypes.LOGOUT_SUCCESS:
      return {
        ...INITIAL_STATE,
        isReady: true,
      };

    case actionTypes.LOGOUT_FAILED:
      return {
        current: action.payload,
        isLoggedIn: true,
        isLoading: false,
        isSuccess: true,
        isReady: true,
      };

    default:
      return state;
  }
};

export default authReducer;
