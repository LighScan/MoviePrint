// @flow
import React from 'react';
import { Provider } from 'react-redux';
import App from './App';
import ErrorBoundary from '../components/ErrorBoundary';

type AppStore = {
  dispatch: (action: any) => any,
  getState: () => any,
  subscribe: (listener: () => void) => (() => void),
  replaceReducer: (reducer: any) => void,
};

type Props = {
  store: AppStore,
};

const Root = ({ store }: Props): React.Node => (
  <Provider store={store}>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </Provider>
);

export default Root;
