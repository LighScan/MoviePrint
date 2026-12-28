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
    this.handleWindowError = this.handleWindowError.bind(this);
    this.handleUnhandledRejection = this.handleUnhandledRejection.bind(this);
  }

  componentDidMount() {
    window.addEventListener('error', this.handleWindowError);
    window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  componentWillUnmount() {
    window.removeEventListener('error', this.handleWindowError);
    window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  handleWindowError(event) {
    this.diagnosticLogPromise = log.error(
      'Uncaught JavaScript error:',
      event.error || event.message || 'Unknown error',
      {
        filename: event.filename,
        line: event.lineno,
        column: event.colno,
      },
    );
  }

  handleUnhandledRejection(event) {
    this.diagnosticLogPromise = log.error(
      'Unhandled JavaScript promise rejection:',
      typeof event.reason === 'undefined' ? 'Unknown rejection' : event.reason,
    );
  }

  componentDidCatch(error, info) {
    this.setState({ hasError: true });
    this.diagnosticLogPromise = log.error(
      'React error boundary caught an exception:',
      error,
      info && info.componentStack,
    );
  }

  onReloadClick() {
    log.info('reloadclick');
    if (platformRuntime.kind === 'native') {
      Promise.resolve(this.diagnosticLogPromise)
        .catch(() => undefined)
        .then(() => window.location.reload());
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
            {platformRuntime.kind === 'native' && (
              <div className={styles.ErrorDetails}>
                A diagnostic log is being saved to your Desktop:
                <br />
                MoviePrint-Error.log
              </div>
            )}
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
