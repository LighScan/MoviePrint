import React from 'react';
import { createRoot } from 'react-dom/client';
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

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('MoviePrint renderer root element was not found.');
}
const root = createRoot(rootElement);
root.render(<Root store={store} history={history} />);
