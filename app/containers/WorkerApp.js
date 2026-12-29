// @flow
import React, { Component } from 'react';
import PropTypes from 'prop-types';
import path from 'path';
import { v4 as uuidV4 } from 'uuid';
import log from '../utils/logger';
import '../app.global.css';
import styles from './App.css';
import SortedVisibleThumbGrid from './VisibleThumbGrid';
import SortedVisibleSceneGrid from './VisibleSceneGrid';
import Conditional from '../components/Conditional';
import ErrorBoundary from '../components/ErrorBoundary';
import { getMoviePrintColor, getVisibleThumbs } from '../utils/utils';
import saveMoviePrint from '../utils/saveMoviePrint';
import {
  DEFAULT_THUMB_COUNT_MAX,
  DEFAULT_THUMB_FORMAT,
  DEFAULT_THUMB_JPG_QUALITY,
  MOVIEPRINT_WIDTH_HEIGHT_SIZE_LIMIT,
  SHEET_VIEW,
  VIEW,
  TRANSFORMOBJECT_INIT,
} from '../utils/constants';
import { resolveRendererRuntimeAdapter } from '../utils/runtimeAdapter';

const platformRuntime = resolveRendererRuntimeAdapter();

type WorkerAppData = {
  [string]: any,
};

type WorkerAppProps = {
  sentData?: WorkerAppData,
  onComplete?: () => void,
  [string]: any,
};

type WorkerAppState = {
  savingMoviePrint: boolean,
  sentData: WorkerAppData,
  thumbObjectBase64s: { [string]: string | void },
  debugKeepView: boolean,
  visibleThumbs: Array<any>,
};

const getFrameSize = (sentData: WorkerAppData): number => {
  const { newThumbWidth, aspectRatioInv } = sentData.scaleValueObject || {};
  const { file } = sentData;
  const originalWidth = Number(file && file.originalWidth);
  const originalHeight = Number(file && file.originalHeight);
  const thumbWidth = Number(newThumbWidth);
  const ratio = Number(aspectRatioInv);

  // Some files reach the export flow before native metadata has populated
  // both dimensions. Never pass NaN/Infinity to the native frame decoder.
  if (
    !Number.isFinite(thumbWidth) ||
    thumbWidth <= 0 ||
    !Number.isFinite(ratio) ||
    ratio <= 0 ||
    !Number.isFinite(originalWidth) ||
    originalWidth <= 0 ||
    !Number.isFinite(originalHeight) ||
    originalHeight <= 0
  ) {
    return 640;
  }

  const thumbHeight = thumbWidth * ratio;
  const frameSize = Math.floor(Math.max(
    Math.min(thumbHeight * 2, originalHeight),
    Math.min(thumbWidth * 2, originalWidth),
  ));
  return Number.isFinite(frameSize) && frameSize > 0 ? frameSize : 640;
};

class WorkerApp extends Component<WorkerAppProps, WorkerAppState> {
  exportStarted: boolean;

  divOfSortedVisibleThumbGridRef: HTMLDivElement | null;

  sortedVisibleThumbGridRef: any;

  constructor(props: WorkerAppProps) {
    super(props);
    this.state = {
      savingMoviePrint: false,
      sentData: {},
      thumbObjectBase64s: {},
      debugKeepView: false,
      visibleThumbs: [],
    };
    this.exportStarted = false;
  }

  componentDidMount(): void {
    log.debug('MoviePrint export renderer mounted');

    if (platformRuntime.kind !== 'native') {
      log.error('The MoviePrint export renderer requires the native macOS host.');
      return;
    }
    if (this.props.sentData) {
      this.prepareSentData(this.props.sentData);
    }
  }

  sendSaveError = (message: string): void => {
    if (platformRuntime.kind === 'native') {
      platformRuntime.sendEvent('received-saved-file-error', message).catch(error => {
        log.error('Could not report the native MoviePrint export error:', error);
      });
      return;
    }
    log.error('MoviePrint export error:', message);
  };

  finishNativeExport = (): void => {
    this.exportStarted = false;
    this.setState({
      savingMoviePrint: false,
      sentData: {},
      visibleThumbs: [],
      thumbObjectBase64s: {},
    }, () => {
      if (typeof this.props.onComplete === 'function') {
        this.props.onComplete();
      }
    });
  };

  captureNativeThumbs = async (
    sentData: WorkerAppData,
    visibleThumbs: Array<any>,
    frameSize: number,
  ): Promise<{ [string]: string | void }> => {
    const { file } = sentData;
    const sessionId = `movieprint-export-${uuidV4()}`;
    const base64ByFrameId = {};

    await platformRuntime.openMediaSession(sessionId, file.path);
    try {
      const batchSize = 6;
      for (let offset = 0; offset < visibleThumbs.length; offset += batchSize) {
        const batch = visibleThumbs.slice(offset, offset + batchSize);
        const frames = await platformRuntime.readMediaFrames(
          sessionId,
          batch.map(thumb => thumb.frameNumber),
          {
            useRatio: file.useRatio,
            frameSize,
            imageFormat: DEFAULT_THUMB_FORMAT,
            jpegQuality: DEFAULT_THUMB_JPG_QUALITY,
            transformObject: file.transformObject || TRANSFORMOBJECT_INIT,
            useAspectRatio: false,
          },
        );

        if (!Array.isArray(frames) || frames.length !== batch.length) {
          throw new Error('The native media engine returned an incomplete MoviePrint export batch.');
        }

        batch.forEach((thumb, index) => {
          // Leave missing frames undefined so Thumb renders its transparent
          // placeholder instead of an invalid empty data:image URL.
          base64ByFrameId[thumb.frameId] = frames[index] && frames[index].base64
            ? frames[index].base64
            : undefined;
        });
      }
    } finally {
      await platformRuntime.closeMediaSession(sessionId).catch(error => {
        log.debug('Could not close the MoviePrint export media session:', error);
      });
    }

    return base64ByFrameId;
  };

  prepareSentData = async (sentData: WorkerAppData): Promise<void> => {
    if (platformRuntime.kind !== 'native') {
      this.sendSaveError('MoviePrint export requires the native macOS host.');
      this.finishNativeExport();
      return;
    }

    if (!sentData || !sentData.file || !sentData.sheet) {
      this.sendSaveError('The selected MoviePrint is missing its export data.');
      this.finishNativeExport();
      return;
    }

    if (sentData.moviePrintWidth > MOVIEPRINT_WIDTH_HEIGHT_SIZE_LIMIT) {
      this.sendSaveError(
        `MoviePrint could not be saved due to sizelimit (width > ${MOVIEPRINT_WIDTH_HEIGHT_SIZE_LIMIT})`,
      );
      this.finishNativeExport();
      return;
    }

    this.exportStarted = false;

    try {
      const thumbsArray = Array.isArray(sentData.sheet.thumbsArray)
        ? sentData.sheet.thumbsArray
        : [];
      const visibleThumbs = getVisibleThumbs(thumbsArray, sentData.visibilityFilter);
      const frameSize = getFrameSize(sentData);
      const base64Object = await this.captureNativeThumbs(sentData, visibleThumbs, frameSize);
      this.setState({
        savingMoviePrint: true,
        sentData,
        visibleThumbs,
        thumbObjectBase64s: base64Object,
      });
    } catch (error) {
      log.error('Could not prepare native MoviePrint export frames:', error);
      this.sendSaveError(error && error.message ? error.message : String(error));
      this.finishNativeExport();
    }
  };

  componentDidUpdate(): void {
    const { sentData, savingMoviePrint, visibleThumbs } = this.state;
    if (!savingMoviePrint || this.exportStarted) {
      return;
    }

    this.exportStarted = true;
    log.debug('MoviePrint export layout is ready; rendering the image.');
    const { file } = sentData;
    const filePath = path.dirname(file.path);
    const outputPath = sentData.settings.defaultOutputPathFromMovie
      ? filePath
      : sentData.settings.defaultOutputPath;

    const savePromise = saveMoviePrint(
      sentData.elementId,
      outputPath,
      sentData.file,
      sentData.sheetId,
      sentData.sheet.name,
      1,
      sentData.settings.defaultOutputFormat,
      sentData.settings.defaultSaveOptionOverwrite,
      sentData.settings.defaultSaveOptionIncludeIndividual,
      visibleThumbs,
      sentData.dataToEmbed,
      sentData.settings.defaultMoviePrintBackgroundColor,
      sentData.settings.defaultMoviePrintName,
      sentData.settings.defaultAllThumbsName,
      sentData.settings.defaultOutputJpgQuality,
      sentData.settings.defaultThumbFormat,
      sentData.settings.defaultThumbJpgQuality,
    );

    Promise.resolve(savePromise)
      .then(() => this.finishNativeExport())
      .catch(error => {
        log.error('Native MoviePrint export failed:', error);
        this.sendSaveError(error && error.message ? error.message : String(error));
        this.finishNativeExport();
      });
  }

  render(): React.Node {
    const { debugKeepView, sentData, savingMoviePrint, thumbObjectBase64s, visibleThumbs } = this.state;
    let sheetView;
    if (savingMoviePrint || debugKeepView) {
      sheetView = sentData.sheet.sheetView;
    }

    return (
      <ErrorBoundary>
        <div>
          {(savingMoviePrint || debugKeepView) && (
            <div
              ref={(r: HTMLDivElement | null) => {
                this.divOfSortedVisibleThumbGridRef = r;
              }}
              className={`${styles.ItemMain}`}
              style={{
                width: `${
                  sheetView !== SHEET_VIEW.TIMELINEVIEW
                    ? sentData.moviePrintWidth
                    : Math.ceil(sentData.scaleValueObject.newMoviePrintTimelineWidth) +
                      Math.ceil(sentData.scaleValueObject.thumbMarginTimeline) * 2
                }px`,
              }}
            >
              <>
                <Conditional if={sheetView === SHEET_VIEW.GRIDVIEW}>
                  <SortedVisibleThumbGrid
                    isViewForPrinting
                    inputRef={r => {
                      this.sortedVisibleThumbGridRef = r;
                    }}
                    showSettings={false}
                    settings={sentData.settings}
                    file={sentData.file}
                    thumbs={visibleThumbs}
                    objectUrlObjects={thumbObjectBase64s}
                    defaultOutputPath={sentData.settings.defaultOutputPath}
                    defaultOutputPathFromMovie={sentData.settings.defaultOutputPathFromMovie}
                    defaultShowDetailsInHeader={sentData.settings.defaultShowDetailsInHeader}
                    defaultShowHeader={sentData.settings.defaultShowHeader}
                    defaultShowImages={sentData.settings.defaultShowImages}
                    defaultShowPathInHeader={sentData.settings.defaultShowPathInHeader}
                    defaultShowTimelineInHeader={sentData.settings.defaultShowTimelineInHeader}
                    defaultThumbInfo={sentData.settings.defaultThumbInfo}
                    defaultThumbInfoRatio={sentData.settings.defaultThumbInfoRatio}
                    selectedThumbId={undefined}
                    colorArray={getMoviePrintColor(DEFAULT_THUMB_COUNT_MAX)}
                    thumbCount={sentData.file.thumbCount}
                    sheetView={sheetView}
                    view={VIEW.STANDARDVIEW}
                    currentSheetId={sentData.currentSheetId || sentData.settings.currentSheetId}
                    scaleValueObject={sentData.scaleValueObject}
                    moviePrintWidth={sentData.moviePrintWidth}
                    keyObject={{}}
                    useBase64
                  />
                </Conditional>
                <Conditional if={sheetView === SHEET_VIEW.TIMELINEVIEW}>
                  <SortedVisibleSceneGrid
                    view={VIEW.STANDARDVIEW}
                    sheetView={sheetView}
                    file={sentData.file}
                    frameCount={sentData.file ? sentData.file.frameCount : undefined}
                    inputRef={r => {
                      this.sortedVisibleThumbGridRef = r;
                    }}
                    keyObject={{}}
                    selectedSceneId={undefined}
                    selectedSceneIdArray={undefined}
                    scaleValueObject={sentData.scaleValueObject}
                    scenes={sentData.scenes}
                    settings={sentData.settings}
                    showSettings={false}
                    objectUrlObjects={thumbObjectBase64s}
                    thumbs={visibleThumbs}
                    useBase64
                  />
                </Conditional>
              </>
            </div>
          )}
        </div>
      </ErrorBoundary>
    );
  }
}

WorkerApp.propTypes = {
  onComplete: PropTypes.func,
  sentData: PropTypes.object,
};

export default WorkerApp;
