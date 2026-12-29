// @flow
import React from 'react';
import { Provider } from 'react-redux';
import App from './App';
import ErrorBoundary from '../components/ErrorBoundary';

type Props = {
  store: Store,
};

const Root = ({ store }: Props) => (
  <Provider store={store}>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </Provider>
);

export default Root;
