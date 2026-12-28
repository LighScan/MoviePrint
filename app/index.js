import React, { Fragment } from 'react';
import { render } from 'react-dom';
import { AppContainer as ReactHotAppContainer } from 'react-hot-loader';
import { ActionCreators as UndoActionCreators } from 'redux-undo';
import Root from './containers/Root';
import { configureStore, history } from './store/configureStore';
import { resolveRendererRuntimeAdapter } from './utils/runtimeAdapter';
import log from './utils/logger';

const platformRuntime = resolveRendererRuntimeAdapter();

// Persist uncaught renderer errors and rejected promises in the native Desktop log.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('error', event => {
    const details = [
      event.message || 'Unknown renderer error',
      event.filename ? `at ${event.filename}:${event.lineno || 0}:${event.colno || 0}` : '',
    ].filter(Boolean).join(' ');
    log.error('Uncaught renderer error:', event.error || details);
  });

  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason instanceof Error
      ? event.reason
      : new Error(typeof event.reason === 'string' ? event.reason : JSON.stringify(event.reason));
    log.error('Unhandled promise rejection:', reason);
  });
}


const store = configureStore();

platformRuntime.subscribe('undo', () => {
  store.dispatch(UndoActionCreators.undo());
});
platformRuntime.subscribe('redo', () => {
  store.dispatch(UndoActionCreators.redo());
});

const AppContainer = process.env.PLAIN_HMR ? Fragment : ReactHotAppContainer;

render(
  <AppContainer>
    <Root store={store} history={history} />
  </AppContainer>,
  document.getElementById('root')
);

// if (module.hot) {
//   module.hot.accept('./containers/Root', () => {
//     // eslint-disable-line global-require
//
//     const NextRoot = require('./containers/Root').default;
//     render(
//       <AppContainer>
//         <NextRoot store={store} history={history} />
//       </AppContainer>,
//       document.getElementById('root')
//     );
//   });
// }
