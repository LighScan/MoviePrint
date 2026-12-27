import React, { Component } from 'react';
import { Button, Divider } from 'semantic-ui-react';
import log from '../utils/logger';
import styles from './ErrorBoundary.css';
import imageDB from '../utils/db';
import { resolveRendererRuntimeAdapter } from '../utils/runtimeAdapter';

const platformRuntime = resolveRendererRuntimeAdapter();
const electron = platformRuntime.kind === 'electron' ? window.require('electron') : undefined;
const ipcRenderer = electron ? electron.ipcRenderer : undefined;

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };

    this.onReloadClick = this.onReloadClick.bind(this);
    this.onResetClick = this.onResetClick.bind(this);
  }

  componentDidCatch(error, info) {
    // Display fallback UI
    this.setState({ hasError: true });
    // You can also log the error to an error reporting service
    log.error(error);
    log.warn(info);
  }

  onReloadClick() {
    log.info('reloadclick');
    if (platformRuntime.kind === 'native') {
      window.location.reload();
      return;
    }
    ipcRenderer.send('reload-application');
  }

  onResetClick() {
    log.info('resetclick');
    if (platformRuntime.kind === 'native') {
      Promise.all([
        imageDB.delete(),
        platformRuntime.deleteReduxState(),
        platformRuntime.deleteFrameScanTables(),
      ])
        .then(() => {
          try {
            window.localStorage.clear();
            window.sessionStorage.clear();
          } catch (storageError) {
            log.warn('Could not clear browser storage during reset:', storageError);
          }
          window.location.reload();
        })
        .catch(error => {
          log.error('Could not reset MoviePrint in the native runtime:', error);
        });
      return;
    }
    ipcRenderer.send('reset-application');
  }

  render() {
    if (this.state.hasError) {
      // You can render any custom fallback UI
      return (
        <div className={`${styles.ErrorContainer}`}>
          <div className={`${styles.ErrorContent}`}>
            SOMETHING WENT WRONG
            {/* <Divider /> */}
            <Button.Group
              size="huge"
              // compact
              style={{
                // marginRight: '20px'
              }}
            >
              <Button
                content="Reset"
                onClick={this.onResetClick}
              />
              <Button.Or />
              <Button
                positive
                content="Reload"
                onClick={this.onReloadClick}
              />
            </Button.Group>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
