import React from 'react';
import { render } from 'react-dom';
import { ActionCreators as UndoActionCreators } from 'redux-undo';
import Root from './containers/Root';
import { configureStore, history } from './store/configureStore';
import { resolveRendererRuntimeAdapter } from './utils/runtimeAdapter';

const platformRuntime = resolveRendererRuntimeAdapter();

const store = configureStore();

platformRuntime.subscribe('undo', () => {
  store.dispatch(UndoActionCreators.undo());
});
platformRuntime.subscribe('redo', () => {
  store.dispatch(UndoActionCreators.redo());
});

render(
  <Root store={store} history={history} />,
  document.getElementById('root')
);
