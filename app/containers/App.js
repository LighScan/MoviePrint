import React, { Component } from 'react';
import { connect } from 'react-redux';
import PropTypes from 'prop-types';
import Dropzone from 'react-dropzone';
import {
  Button,
  Container,
  Dimmer,
  Divider,
  Form,
  Grid,
  Header,
  Icon,
  Loader,
  Modal,
  Popup,
  Progress,
} from 'semantic-ui-react';
import uuidV4 from 'uuid/v4';
import { Line, defaults } from 'react-chartjs-2';
import path from 'path';
import log from '../utils/logger';
import extract from 'png-chunks-extract';
import text from 'png-chunk-text';
import { Zoom, ToastContainer, toast } from 'react-toastify';
import axios from 'axios';
import compareVersions from 'compare-versions';
import * as faceapi from 'face-api.js';
import { resolveRendererRuntimeAdapter, subscribeNativeIPCEvent } from '../utils/runtimeAdapter';
import {
  createNativeFaceScanner,
  resolveNativeFaceOccurrences,
} from '../utils/nativeFaceDetection';
import imageDB from '../utils/db';
import { recaptureNativeFrames } from '../utils/nativeThumbnailPipeline';

import '../app.global.css';
import FileList from './FileList';
import SettingsList from './SettingsList';
import SortedVisibleThumbGrid from './VisibleThumbGrid';
import SortedVisibleSceneGrid from './VisibleSceneGrid';
import WorkerApp from './WorkerApp';
import Conditional from '../components/Conditional';
import HeaderComponent from '../components/HeaderComponent';
import EditTransformModal from '../components/EditTransformModal';
import FloatingMenu from '../components/FloatingMenu';
import Footer from '../components/Footer';
import VideoPlayer from '../components/VideoPlayer';
import Scrub from '../components/Scrub';
import getScaleValueObject from '../utils/getScaleValueObject';
import {
  calculateSceneListFromDifferenceArray,
  createSceneArray,
  doesFileFolderExist,
  doesSheetExist,
  getAdjacentSceneIndicesFromCut,
  getColumnCount,
  getEDLscenes,
  getFrameNumberWithSceneOrThumbId,
  getFile,
  getFileName,
  getFilePath,
  getFileStatsObject,
  getFileTransformObject,
  getFrameCount,
  getFramenumbersOfSheet,
  getHighestFrame,
  getLeftAndRightThumb,
  getLowestFrame,
  getMoviePrintColor,
  getNewSheetName,
  getObjectProperty,
  getParentSheetId,
  getSceneFromFrameNumber,
  getSecondsPerRow,
  getSheet,
  getSheetCount,
  getSheetFilter,
  getSheetId,
  getSheetIdArray,
  getSheetName,
  getSheetType,
  getSheetView,
  getShotNumber,
  getThumbsCount,
  getThumbsCountOfArray,
  getVisibleThumbs,
  isEquivalent,
  limitFrameNumberWithinMovieRange,
  limitRange,
  pad,
  prepareDataToExportOrEmbed,
  repairFrameScanData,
} from '../utils/utils';
import {
  deleteFaceDescriptorFromFaceScanArray,
  determineAndInsertFaceGroupNumber,
  filterArray,
  getFaceIdArrayFromThumbs,
  getIntervalArray,
  getOccurrencesOfFace,
  insertFaceOccurrence,
  sortArray,
  sortThumbsArray,
} from '../utils/utilsSortAndFilter';
import { RotateFlags } from '../utils/openCVProperties';
import styles from './App.css';
import stylesPop from '../components/Popup.css';
import {
  addIntervalSheet,
  addMoviesToList,
  addNewThumbsWithOrder,
  addScenesFromSceneList,
  addScenesWithoutCapturingThumbs,
  addThumb,
  addThumbs,
  changeThumb,
  changeThumbArray,
  changeAndSortThumbArray,
  clearMovieList,
  clearScenes,
  cutScene,
  deleteSheets,
  duplicateSheet,
  hideMovielist,
  hideSettings,
  mergeScenes,
  removeMovieListItem,
  replaceFileDetails,
  setCurrentFileId,
  setCurrentSheetId,
  setDefaultCachedFramesSize,
  setDefaultColumnCount,
  setDefaultDetectInOutPoint,
  setDefaultEmbedFilePath,
  setDefaultEmbedFrameNumbers,
  setDefaultFaceSizeThreshold,
  setDefaultFaceConfidenceThreshold,
  setDefaultFaceUniquenessThreshold,
  setDefaultFrameinfoBackgroundColor,
  setDefaultFrameinfoColor,
  setDefaultFrameinfoMargin,
  setDefaultFrameinfoPosition,
  setDefaultFrameinfoScale,
  setDefaultMarginRatio,
  setDefaultOutputJpgQuality,
  setDefaultThumbJpgQuality,
  setDefaultMoviePrintBackgroundColor,
  setDefaultMoviePrintName,
  setDefaultSingleThumbName,
  setDefaultAllThumbsName,
  setDefaultMoviePrintWidth,
  setDefaultOpenFileExplorerAfterSaving,
  setDefaultOutputFormat,
  setDefaultThumbFormat,
  setDefaultOutputPath,
  setDefaultOutputPathFromMovie,
  setDefaultPaperAspectRatioInv,
  setDefaultRoundedCorners,
  setDefaultSaveOptionIncludeIndividual,
  setDefaultSaveOptionOverwrite,
  setDefaultSceneDetectionThreshold,
  setDefaultSheetView,
  setDefaultShotDetectionMethod,
  setDefaultShowDetailsInHeader,
  setDefaultShowHeader,
  setDefaultShowImages,
  setDefaultShowFaceRect,
  setDefaultShowPaperPreview,
  setDefaultShowPathInHeader,
  setDefaultShowTimelineInHeader,
  setDefaultThumbCount,
  setDefaultThumbInfo,
  setDefaultThumbnailScale,
  setDefaultTimelineViewFlow,
  setDefaultTimelineViewMinDisplaySceneLengthInFrames,
  setDefaultTimelineViewSecondsPerRow,
  setDefaultTimelineViewWidthScale,
  setEmailAddress,
  setView,
  setVisibilityFilter,
  setZoomLevel,
  showAllThumbs,
  showMovielist,
  showSettings,
  showThumbsByFrameNumberArray,
  rotateWidthAndHeight,
  updateAspectRatio,
  updateCropping,
  updateFileDetails,
  updateFileDetailUseRatio,
  updateFileMissingStatus,
  updateFileScanStatus,
  updateFrameNumberAndColorArray,
  updateInOutPoint,
  updateOrder,
  updateSceneArray,
  updateSheetColumnCount,
  updateSheetCounter,
  updateSheetFilter,
  updateSheetName,
  updateSheetParent,
  updateSheetSecondsPerRow,
  updateSheetType,
  updateSheetView,
} from '../actions';
import {
  DEFAULT_COLUMN_COUNT,
  DEFAULT_MIN_MOVIEPRINTWIDTH_MARGIN,
  IN_OUT_POINT_SEARCH_LENGTH,
  IN_OUT_POINT_SEARCH_THRESHOLD,
  DEFAULT_THUMB_COUNT_MAX,
  DEFAULT_THUMB_COUNT,
  DEFAULT_TIMELINEVIEW_SECONDS_PER_ROW,
  DEFAULT_VIDEO_PLAYER_CONTROLLER_HEIGHT,
  EXPORT_FORMAT_OPTIONS,
  FILTER_METHOD,
  FRAMESDB_PATH,
  MENU_FOOTER_HEIGHT,
  MENU_HEADER_HEIGHT,
  ROTATION_OPTIONS,
  SCALE_VALUE_ARRAY,
  SHEET_TYPE,
  SHEET_VIEW,
  SHOT_DETECTION_METHOD,
  SORT_METHOD,
  THUMB_SELECTION,
  TRANSFORMOBJECT_INIT,
  URL_FEEDBACK_FORM,
  URL_GITHUB_LATEST_RELEASE_API,
  URL_GITHUB_RELEASES_PAGE,
  VIEW,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
  ZOOM_SCALE,
} from '../utils/constants';
import { deleteTableFramelist } from '../utils/utilsForIndexedDB';

import startupImg from '../img/MoviePrint-steps.svg';

const platformRuntime = resolveRendererRuntimeAdapter();
const FLOATING_MENU_RESERVED_HEIGHT = 48;
const nativeFaceScanner = createNativeFaceScanner({
  faceApi: faceapi,
  createFaceId: uuidV4,
});

// Native runtime equivalent of the legacy 3-centre OpenCV chart estimate.
// The manually selected scene threshold remains the value used to create scenes;
// this estimate is only the green reference line in the existing detection chart.
const calculateNativeSceneThreshold = differenceValues => {
  const histogram = Array(256).fill(0);
  differenceValues.forEach(value => {
    const numericValue = Number(value);
    const bucket = Math.max(0, Math.min(255, Math.round(Number.isFinite(numericValue) ? numericValue : 0)));
    histogram[bucket] += 1;
  });
  const points = histogram.map((count, x) => ({ x, y: count }));
  const initialSets = [
    [0, 127, 255],
    [42, 127, 212],
    [85, 170, 255],
    [0, 85, 170],
    [64, 128, 192],
  ];
  let bestCenters = initialSets[0].map(index => ({ ...points[index] }));
  let bestCompactness = Number.POSITIVE_INFINITY;

  initialSets.forEach(initialSet => {
    let centers = initialSet.map(index => ({ ...points[index] }));
    for (let iteration = 0; iteration < 10; iteration += 1) {
      const clusters = [[], [], []];
      points.forEach(point => {
        let closestIndex = 0;
        let closestDistance = Number.POSITIVE_INFINITY;
        centers.forEach((center, index) => {
          const dx = point.x - center.x;
          const dy = point.y - center.y;
          const distance = dx * dx + dy * dy;
          if (distance < closestDistance) {
            closestDistance = distance;
            closestIndex = index;
          }
        });
        clusters[closestIndex].push(point);
      });

      let maximumShift = 0;
      centers = centers.map((center, index) => {
        const cluster = clusters[index];
        if (cluster.length === 0) return center;
        const nextCenter = {
          x: cluster.reduce((sum, point) => sum + point.x, 0) / cluster.length,
          y: cluster.reduce((sum, point) => sum + point.y, 0) / cluster.length,
        };
        maximumShift = Math.max(
          maximumShift,
          Math.hypot(nextCenter.x - center.x, nextCenter.y - center.y),
        );
        return nextCenter;
      });
      if (maximumShift <= 0.1) break;
    }

    let compactness = 0;
    points.forEach(point => {
      const distance = Math.min(...centers.map(center => {
        const dx = point.x - center.x;
        const dy = point.y - center.y;
        return dx * dx + dy * dy;
      }));
      compactness += distance;
    });
    if (compactness < bestCompactness) {
      bestCompactness = compactness;
      bestCenters = centers;
    }
  });

  const mainCenter = bestCenters.reduce((best, center) =>
    center.y > best.y ? center : best,
  );
  return Math.round(mainCenter.x) * 2 + 1;
};


const electronRuntime = platformRuntime.kind === 'electron' && typeof window.require === 'function'
  ? window.require('electron')
  : undefined;
const ipcRenderer = electronRuntime
  ? electronRuntime.ipcRenderer
  : {
      on: (channel, listener) =>
        subscribeNativeIPCEvent(platformRuntime, channel, listener),
      send: (channel, ...args) => {
        platformRuntime.sendIPC(channel, ...args).catch(error => {
          log.error('The native host has not migrated this IPC channel yet:', channel, error);
        });
      },
    };
const dialog = electronRuntime && electronRuntime.remote ? electronRuntime.remote.dialog : undefined;
const fs = platformRuntime.kind === 'electron' ? window.require('fs') : undefined;
const opencv = platformRuntime.kind === 'electron' ? window.require('opencv4nodejs') : undefined;

const moviePrintDB = platformRuntime.kind === 'native'
  ? undefined
  : (() => {
      const Database = window.require('better-sqlite3');
      const database = new Database(FRAMESDB_PATH, { verbose: console.log });
      database.pragma('journal_mode = WAL');
      return database;
    })();

// const DEV_OPENCV_SCENE_DETECTION = process.env.DEV_OPENCV_SCENE_DETECTION === 'true';

// Disable animating charts by default.
defaults.global.animation = false;

const returnSheetProperties = (
  columnCount = DEFAULT_COLUMN_COUNT,
  thumbCount = DEFAULT_THUMB_COUNT,
  secondsPerRowTemp = undefined,
) => {
  return {
    columnCountTemp: columnCount,
    thumbCountTemp: thumbCount,
    columnCount,
    thumbCount,
    secondsPerRowTemp,
  };
};

class App extends Component {
  constructor() {
    super();

    this.webviewRef = React.createRef();
    this.dropzoneRef = React.createRef();
    this.videoPlayer = React.createRef();

    const emptyColorsArray = getMoviePrintColor(DEFAULT_THUMB_COUNT_MAX);

    this.state = {
      containerHeight: 360,
      containerWidth: 640,
      secondsPerRowTemp: DEFAULT_TIMELINEVIEW_SECONDS_PER_ROW,
      columnCountTemp: DEFAULT_COLUMN_COUNT,
      thumbCountTemp: DEFAULT_THUMB_COUNT,
      columnCount: DEFAULT_COLUMN_COUNT,
      thumbCount: DEFAULT_THUMB_COUNT,
      reCapture: true,
      emptyColorsArray,
      scaleValueObject: undefined,
      savingMoviePrint: false,
      nativeExportData: undefined,
      selectedThumbsArray: [],
      jumpToFrameNumber: undefined,
      // file match needs to be in sync with addMoviesToList(), onReplaceMovieListItemClick() and onDrop() !!!
      accept: 'video/*,.divx,.mkv,.ogg,.VOB,',
      dropzoneActive: false,
      loadingFirstFile: false,
      keyObject: {
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        which: undefined,
      },
      filesToLoad: [],
      showFeedbackForm: false,
      feedbackFormIsLoading: false,
      intendToCloseFeedbackForm: false,
      opencvVideo: undefined,
      appInfo: undefined,
      showScrubWindow: false,
      scrubThumb: undefined,
      scrubScene: undefined,
      showChart: false,
      chartData: {
        labels: ['Inpoint', 'Outpoint'],
        datasets: [
          {
            label: 'Empty dataset',
            backgroundColor: 'rgb(0, 99, 132)',
            data: [0, 0],
          },
        ],
      },
      fileScanRunning: false,
      sheetsToPrint: [],
      sheetsToUpdate: [],
      savingAllMoviePrints: false,
      showTransformModal: false,
      transformObject: {},
      objectUrlObjects: {},
      fileIdToBeRecaptured: undefined,
      fileIdToBeCaptured: undefined,
      requestIdleCallbackForScenesHandle: undefined,
      requestIdleCallbackForObjectUrlHandle: undefined,
    };

    this.handleKeyPress = this.handleKeyPress.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);

    this.onSelectThumbMethod = this.onSelectThumbMethod.bind(this);
    this.onDeselectThumbMethod = this.onDeselectThumbMethod.bind(this);

    this.showMovielist = this.showMovielist.bind(this);
    this.hideMovielist = this.hideMovielist.bind(this);
    this.toggleMovielist = this.toggleMovielist.bind(this);
    this.toggleSettings = this.toggleSettings.bind(this);
    this.showSettings = this.showSettings.bind(this);
    this.hideSettings = this.hideSettings.bind(this);
    this.onShowAllThumbs = this.onShowAllThumbs.bind(this);
    this.onViewToggle = this.onViewToggle.bind(this);
    this.onChangeThumb = this.onChangeThumb.bind(this);
    this.onAddThumb = this.onAddThumb.bind(this);
    this.onScrubReturn = this.onScrubReturn.bind(this);
    this.onScrubClick = this.onScrubClick.bind(this);
    this.onExpandClick = this.onExpandClick.bind(this);
    this.onAddThumbClick = this.onAddThumbClick.bind(this);
    this.onJumpToCutThumbClick = this.onJumpToCutThumbClick.bind(this);
    this.onJumpToCutSceneClick = this.onJumpToCutSceneClick.bind(this);
    this.onCutSceneClick = this.onCutSceneClick.bind(this);
    this.onMergeSceneClick = this.onMergeSceneClick.bind(this);
    this.openMoviesDialog = this.openMoviesDialog.bind(this);
    this.onOpenFeedbackForm = this.onOpenFeedbackForm.bind(this);
    this.onCloseFeedbackForm = this.onCloseFeedbackForm.bind(this);
    this.onSaveMoviePrint = this.onSaveMoviePrint.bind(this);
    this.onSaveAllMoviePrints = this.onSaveAllMoviePrints.bind(this);

    this.updatecontainerWidthAndHeight = this.updatecontainerWidthAndHeight.bind(this);
    this.updateScaleValue = this.updateScaleValue.bind(this);
    this.recaptureAllFrames = this.recaptureAllFrames.bind(this);

    this.onFileListElementClick = this.onFileListElementClick.bind(this);
    this.onBackToParentClick = this.onBackToParentClick.bind(this);
    this.onAddIntervalSheet = this.onAddIntervalSheet.bind(this);
    this.onAddIntervalSheetClick = this.onAddIntervalSheetClick.bind(this);
    this.onAddFaceSheetClick = this.onAddFaceSheetClick.bind(this);
    this.onErrorPosterFrame = this.onErrorPosterFrame.bind(this);
    this.getThumbsForFile = this.getThumbsForFile.bind(this);
    this.onFinishedGettingFaces = this.onFinishedGettingFaces.bind(this);
    this.optimiseGridLayout = this.optimiseGridLayout.bind(this);

    this.onChangeRow = this.onChangeRow.bind(this);
    this.onChangeColumn = this.onChangeColumn.bind(this);
    this.onChangeColumnAndApply = this.onChangeColumnAndApply.bind(this);
    this.onChangeShowFaceRectClick = this.onChangeShowFaceRectClick.bind(this);
    this.onShowPaperPreviewClick = this.onShowPaperPreviewClick.bind(this);
    this.onOutputPathFromMovieClick = this.onOutputPathFromMovieClick.bind(this);
    this.onPaperAspectRatioClick = this.onPaperAspectRatioClick.bind(this);
    this.onDetectInOutPointClick = this.onDetectInOutPointClick.bind(this);
    this.onReCaptureClick = this.onReCaptureClick.bind(this);
    this.onApplyNewGridClick = this.onApplyNewGridClick.bind(this);
    this.onCancelClick = this.onCancelClick.bind(this);

    this.onChangeMargin = this.onChangeMargin.bind(this);
    this.onChangeOutputJpgQuality = this.onChangeOutputJpgQuality.bind(this);
    this.onChangeThumbJpgQuality = this.onChangeThumbJpgQuality.bind(this);
    this.onChangeFaceSizeThreshold = this.onChangeFaceSizeThreshold.bind(this);
    this.onChangeFaceConfidenceThreshold = this.onChangeFaceConfidenceThreshold.bind(this);
    this.onChangeFaceUniquenessThreshold = this.onChangeFaceUniquenessThreshold.bind(this);
    this.onChangeDefaultZoomLevel = this.onChangeDefaultZoomLevel.bind(this);
    this.onChangeFrameinfoScale = this.onChangeFrameinfoScale.bind(this);
    this.onChangeFrameinfoMargin = this.onChangeFrameinfoMargin.bind(this);
    this.onChangeMinDisplaySceneLength = this.onChangeMinDisplaySceneLength.bind(this);
    this.onChangeSceneDetectionThreshold = this.onChangeSceneDetectionThreshold.bind(this);
    this.onChangeTimelineViewSecondsPerRow = this.onChangeTimelineViewSecondsPerRow.bind(this);
    this.onChangeTimelineViewWidthScale = this.onChangeTimelineViewWidthScale.bind(this);
    this.onTimelineViewFlowClick = this.onTimelineViewFlowClick.bind(this);
    this.onToggleHeaderClick = this.onToggleHeaderClick.bind(this);
    this.onToggleImagesClick = this.onToggleImagesClick.bind(this);
    this.onToggleFaceRectClick = this.onToggleFaceRectClick.bind(this);
    this.onShowPathInHeaderClick = this.onShowPathInHeaderClick.bind(this);
    this.onShowDetailsInHeaderClick = this.onShowDetailsInHeaderClick.bind(this);
    this.onShowTimelineInHeaderClick = this.onShowTimelineInHeaderClick.bind(this);
    this.onRoundedCornersClick = this.onRoundedCornersClick.bind(this);
    this.onToggleShowHiddenThumbsClick = this.onToggleShowHiddenThumbsClick.bind(this);
    this.onUpdateSheetFilter = this.onUpdateSheetFilter.bind(this);
    this.onShowHiddenThumbsClick = this.onShowHiddenThumbsClick.bind(this);
    this.onThumbInfoClick = this.onThumbInfoClick.bind(this);
    this.onSetViewClick = this.onSetViewClick.bind(this);
    this.onImportMoviePrint = this.onImportMoviePrint.bind(this);
    this.onOpenFileExplorer = this.onOpenFileExplorer.bind(this);
    this.onClearMovieList = this.onClearMovieList.bind(this);
    this.onChangeSheetViewClick = this.onChangeSheetViewClick.bind(this);
    this.onSubmitMoviePrintNameClick = this.onSubmitMoviePrintNameClick.bind(this);
    this.toggleSheetView = this.toggleSheetView.bind(this);
    this.setOrToggleDefaultSheetView = this.setOrToggleDefaultSheetView.bind(this);
    this.onSetSheetClick = this.onSetSheetClick.bind(this);
    this.onDuplicateSheetClick = this.onDuplicateSheetClick.bind(this);
    this.onConvertToIntervalBasedClick = this.onConvertToIntervalBasedClick.bind(this);
    this.onExportSheetClick = this.onExportSheetClick.bind(this);
    this.onScanMovieListItemClick = this.onScanMovieListItemClick.bind(this);
    this.onReplaceMovieListItemClick = this.onReplaceMovieListItemClick.bind(this);
    this.onEditTransformListItemClick = this.onEditTransformListItemClick.bind(this);
    this.onChangeTransform = this.onChangeTransform.bind(this);
    this.onRemoveMovieListItem = this.onRemoveMovieListItem.bind(this);
    this.onDeleteSheetClick = this.onDeleteSheetClick.bind(this);
    this.onChangeDefaultMoviePrintName = this.onChangeDefaultMoviePrintName.bind(this);
    this.onChangeOutputPathClick = this.onChangeOutputPathClick.bind(this);
    this.onFrameinfoPositionClick = this.onFrameinfoPositionClick.bind(this);
    this.onOutputFormatClick = this.onOutputFormatClick.bind(this);
    this.onThumbFormatClick = this.onThumbFormatClick.bind(this);
    this.onCachedFramesSizeClick = this.onCachedFramesSizeClick.bind(this);
    this.onOverwriteClick = this.onOverwriteClick.bind(this);
    this.onIncludeIndividualClick = this.onIncludeIndividualClick.bind(this);
    this.onEmbedFrameNumbersClick = this.onEmbedFrameNumbersClick.bind(this);
    this.onEmbedFilePathClick = this.onEmbedFilePathClick.bind(this);
    this.onOpenFileExplorerAfterSavingClick = this.onOpenFileExplorerAfterSavingClick.bind(this);
    this.onThumbnailScaleClick = this.onThumbnailScaleClick.bind(this);
    this.onMoviePrintWidthClick = this.onMoviePrintWidthClick.bind(this);
    this.onShotDetectionMethodClick = this.onShotDetectionMethodClick.bind(this);
    this.runSceneDetection = this.runSceneDetection.bind(this);
    this.cancelFileScan = this.cancelFileScan.bind(this);
    this.calculateSceneList = this.calculateSceneList.bind(this);
    this.onToggleDetectionChart = this.onToggleDetectionChart.bind(this);
    this.onSortSheet = this.onSortSheet.bind(this);
    this.onFilterSheet = this.onFilterSheet.bind(this);
    this.addFaceData = this.addFaceData.bind(this);
    this.getFaceData = this.getFaceData.bind(this);
    this.onHideDetectionChart = this.onHideDetectionChart.bind(this);
    this.checkForUpdates = this.checkForUpdates.bind(this);

    this.pullScenesFromOpencvWorker = this.pullScenesFromOpencvWorker.bind(this);

    // moving ipcRenderer into constructor so it gets executed even when
    // the component can not mount and the ErrorBoundary kicks in
    platformRuntime.subscribe('delete-all-tables', () => {
      log.debug('delete-all-tables');
      platformRuntime.deleteFrameScanTables().catch(error => log.error(error));
      platformRuntime.deleteReduxState().catch(error => log.error(error));
      deleteTableFramelist();
    });

    if (platformRuntime.kind === 'native') {
      this.unsubscribeNativeFileDrop = platformRuntime.subscribe('native-files-dropped', (event, files) => {
        this.onDrop(Array.isArray(files) ? files : []);
      });
      this.unsubscribeNativeFileDragEntered = platformRuntime.subscribe('native-files-drag-entered', () => {
        this.onDragEnter();
      });
      this.unsubscribeNativeFileDragExited = platformRuntime.subscribe('native-files-drag-exited', () => {
        this.onDragLeave();
      });
    }
  }

  static getDerivedStateFromProps(props, state) {
    const { currentFileId, currentSheetId, file, settings, sheetsByFileId, scenes, visibilitySettings } = props;
    const { defaultShowPaperPreview } = settings;
    const { containerWidth } = state;

    // update scaleValueObject, sheetProperties, opencvVideo if file/sheet/thumbcount changes
    if (file !== undefined) {
      const newThumbCount = getThumbsCount(
        sheetsByFileId,
        file.id,
        currentSheetId,
        settings,
        visibilitySettings.visibilityFilter,
      );

      if (
        state.currentFileIdInState !== currentFileId ||
        state.currentSheetIdInState !== currentSheetId ||
        state.currentThumbCountInState !== newThumbCount
      ) {
        const { columnCountTemp, thumbCountTemp, containerHeight, currentSecondsPerRow } = state;

        let opencvVideo;
        if (getObjectProperty(() => file.path) && platformRuntime.kind === 'electron') {
          try {
            opencvVideo = new opencv.VideoCapture(file.path);
          } catch (e) {
            log.error(e);
          }
        }

        const secondsPerRow = getSecondsPerRow(sheetsByFileId, currentFileId, currentSheetId, settings);
        const columnCount = getColumnCount(sheetsByFileId, file.id, currentSheetId, settings);

        const sheetProperties = returnSheetProperties(columnCount, newThumbCount, secondsPerRow);

        const scaleValueObject = getScaleValueObject(
          file,
          settings,
          visibilitySettings,
          columnCountTemp,
          thumbCountTemp,
          containerWidth,
          containerHeight,
          undefined,
          defaultShowPaperPreview,
          undefined,
          scenes,
          currentSecondsPerRow,
        );

        return {
          opencvVideo,
          scaleValueObject,
          currentFilePathInState: file.path,
          currentFileIdInState: currentFileId,
          currentSheetIdInState: currentSheetId,
          currentThumbCountInState: newThumbCount,
          ...sheetProperties,
        };
      }
    }

    // initial scaleValueObject
    let scaleValueObject;
    if (state.scaleValueObject === undefined) {
      scaleValueObject = getScaleValueObject(
        undefined,
        settings,
        visibilitySettings,
        undefined,
        undefined,
        containerWidth,
      );
    }

    return {
      ...(scaleValueObject !== undefined && { scaleValueObject }), // don't add it if it is undefined, it would overwrite itself
    };
  }

  componentDidMount() {
    const {
      currentFileId,
      currentSecondsPerRow,
      currentSheetId,
      dispatch,
      file,
      files,
      scenes,
      settings,
      sheetsByFileId,
      visibilitySettings,
    } = this.props;
    const { columnCountTemp, thumbCountTemp, containerWidth, containerHeight } = this.state;
    const { defaultZoomLevel = ZOOM_SCALE, visibilityFilter } = visibilitySettings;

    ipcRenderer.on('progress', (event, fileId, progressBarPercentage) => {
      this.setState({
        progressBarPercentage: Math.ceil(progressBarPercentage),
      });
      if (progressBarPercentage === 100) {
        toast.update(fileId, {
          className: `${stylesPop.toast} ${stylesPop.toastSuccess}`,
          progress: null,
          render: 'Detection finished',
          hideProgressBar: true,
          autoClose: 3000,
          closeButton: true,
          closeOnClick: true,
        });
      } else {
        toast.update(fileId, {
          progress: progressBarPercentage / 100.0,
        });
      }
    });

    ipcRenderer.on(
      'progressMessage',
      (
        event,
        status,
        message,
        time = 3000,
        toastId = undefined,
        shouldMessageUpdate = false,
        additionalProperties = undefined,
      ) => {
        if (shouldMessageUpdate && toastId !== undefined) {
          this.updateMessage(message, time, status, toastId, additionalProperties);
        }
        this.showMessage(message, time, status, toastId, additionalProperties);
      },
    );

    ipcRenderer.on('error-savingMoviePrint', () => {
      if (platformRuntime.kind !== 'electron') return;
      if (this.state.savingMoviePrint) {
        setTimeout(this.setState({ savingMoviePrint: false }), 1000); // adding timeout to prevent clicking multiple times
      }
      ipcRenderer.send('reload-workerWindow');
    });

    ipcRenderer.on(
      'receive-get-file-details',
      (
        event,
        fileId,
        filePath,
        posterFrameId,
        frameCount,
        width,
        height,
        fps,
        fourCC,
        onlyReplace = false,
        onlyImport = false,
      ) => {
        dispatch(updateFileDetails(fileId, frameCount, width, height, fps, fourCC));
        ipcRenderer.send(
          'message-from-mainWindow-to-opencvWorkerWindow',
          'send-get-poster-frame',
          fileId,
          filePath,
          posterFrameId,
          onlyReplace,
          onlyImport,
        );
      },
    );

    // poster frames don't have thumbId
    ipcRenderer.on(
      'receive-get-poster-frame',
      (event, fileId, filePath, posterFrameId, frameNumber, useRatio, onlyReplace = false, onlyImport = false) => {
        dispatch(updateFileDetailUseRatio(fileId, useRatio));

        // get all posterframes
        if (!onlyReplace || !onlyImport) {
          ipcRenderer.send(
            'message-from-mainWindow-to-opencvWorkerWindow',
            'send-get-in-and-outpoint',
            fileId,
            filePath,
            useRatio,
            settings.defaultDetectInOutPoint,
          );
        }
      },
    );

    ipcRenderer.on('receive-get-in-and-outpoint', (event, fileId, fadeInPoint, fadeOutPoint) => {
      const { filesToLoad } = this.state;

      dispatch(updateInOutPoint(fileId, fadeInPoint, fadeOutPoint));

      // check if this was not the last file coming back from the renderer
      if (filesToLoad.length > 0) {
        // check if the movie just coming back from the renderer should be displayed
        // this parameter is set in onDrop (when files are added)
        if (filesToLoad[0].displayMe) {
          this.onAddIntervalSheetClick(filesToLoad[0].id);
        }

        // state should be immutable, therefor
        // make a copy with slice, then remove the first item with shift, then set new state
        const copyOfFilesToLoad = filesToLoad.slice();
        copyOfFilesToLoad.shift();
        this.setState({
          filesToLoad: copyOfFilesToLoad,
          loadingFirstFile: false,
        });
      }
    });

    ipcRenderer.on('failed-to-open-file', (event, fileId) => {
      if (this.state.filesToLoad.length > 0) {
        // state should be immutable, therefor
        // make a copy with slice, then remove the first item with shift, then set new state
        const copyOfFilesToLoad = this.state.filesToLoad.slice();
        copyOfFilesToLoad.shift();
        this.setState({
          filesToLoad: copyOfFilesToLoad,
        });
        dispatch(removeMovieListItem(fileId));
      }
    });

    ipcRenderer.on('update-objectUrl', (event, frameId, objectUrl) => {
      const { objectUrlObjects } = this.state;

      // create copy so the state does not get mutated
      const copyOfObject = { ...objectUrlObjects };

      // Update object's name property.
      copyOfObject[frameId] = objectUrl;

      this.setState({
        objectUrlObjects: copyOfObject,
      });
    });

    ipcRenderer.on('send-arrayOfObjectUrls', (event, arrayOfObjectUrls) => {
      const { objectUrlObjects, requestIdleCallbackForObjectUrlHandle } = this.state;

      // if arrayOfObjectUrls not empty setState and renew
      if (arrayOfObjectUrls.length !== 0) {
        // create copy so the state does not get mutated
        const copyOfObject = { ...objectUrlObjects };
        arrayOfObjectUrls.map(item => {
          copyOfObject[item.frameId] = item.objectUrl;
          return undefined;
        });
        this.setState({
          objectUrlObjects: copyOfObject,
        });
        const newRequestIdleCallbackHandle = window.requestIdleCallback(this.pullObjectUrlFromdatabaseWorkerWindow);
        this.setState({
          requestIdleCallbackForObjectUrlHandle: newRequestIdleCallbackHandle,
        });
        log.debug('now I requestIdleCallbackForObjectUrl again');
      } else {
        // cancel pullObjectUrlFromdatabaseWorkerWindow
        window.cancelIdleCallback(requestIdleCallbackForObjectUrlHandle);
        this.setState({
          requestIdleCallbackForObjectUrlHandle: undefined,
        });
      }
    });

    ipcRenderer.on('start-requestIdleCallback-for-objectUrlQueue', event => {
      const { requestIdleCallbackForObjectUrlHandle } = this.state;

      // start requestIdleCallback until it is cancelled
      if (requestIdleCallbackForObjectUrlHandle === undefined) {
        const newRequestIdleCallbackHandle = window.requestIdleCallback(this.pullObjectUrlFromdatabaseWorkerWindow);
        this.setState({
          requestIdleCallbackForObjectUrlHandle: newRequestIdleCallbackHandle,
        });
        log.debug('now I requestIdleCallbackForObjectUrl');
      } else {
        log.debug(
          'requestIdleCallbackForObjectUrl already running. no new requestIdleCallbackForObjectUrl will be started.',
        );
      }
    });

    ipcRenderer.on('update-frameNumber-and-colorArray', (event, frameNumberAndColorArray) => {
      dispatch(updateFrameNumberAndColorArray(frameNumberAndColorArray));
    });

    ipcRenderer.on('update-sort-order', (event, detectionArray) => {
      // dispatch(updateFrameNumberAndColorArray(detectionArray));
    });

    ipcRenderer.on(
      'finished-getting-faces',
      (event, fileId, sheetId, detectionArray, faceSortMethod, updateSheet = false) => {
        this.onFinishedGettingFaces(fileId, sheetId, detectionArray, faceSortMethod, updateSheet);
      },
    );

    ipcRenderer.on('finished-getting-thumbs', (event, fileId, sheetId) => {
      const { settings, sheetsByFileId } = this.props;

      // check if this is savingAllMoviePrints
      // if so change its status from gettingThumbs to readyForPrinting
      if (this.state.savingAllMoviePrints && this.state.sheetsToPrint.length > 0) {
        if (
          this.state.sheetsToPrint.findIndex(item => item.fileId === fileId && item.status === 'gettingThumbs') > -1
        ) {
          // log.debug(this.state.sheetsToPrint);
          // state should be immutable, therefor
          const sheetsToPrint = this.state.sheetsToPrint.map(item => {
            if (item.fileId !== fileId) {
              // This isn't the item we care about - keep it as-is
              return item;
            }
            // Otherwise, this is the one we want - return an updated value
            return {
              ...item,
              status: 'readyForPrinting',
            };
          });
          // log.debug(sheetsToPrint);
          this.setState({
            sheetsToPrint,
          });
        }
      }

      // update artificial sceneArray if interval scene
      if (getSheetType(sheetsByFileId, fileId, sheetId, settings) === SHEET_TYPE.INTERVAL) {
        const sceneArray = createSceneArray(sheetsByFileId, fileId, sheetId);
        dispatch(updateSceneArray(fileId, sheetId, sceneArray));
      }
    });

    ipcRenderer.on('clearScenes', (event, fileId, sheetId) => {
      dispatch(clearScenes(fileId, sheetId));
    });

    ipcRenderer.on('received-get-file-scan', (event, fileId, filePath, useRatio, sheetId) => {
      const { files } = this.props;
      const { requestIdleCallbackForScenesHandle } = this.state;
      const file = getFile(files, fileId);

      // cancel pullScenesFromOpencvWorker
      window.cancelIdleCallback(requestIdleCallbackForScenesHandle);
      this.setState({
        requestIdleCallbackForScenesHandle: undefined,
      });
      log.debug('now I cancelIdleCallbackForScenes');

      this.setState({
        fileScanRunning: false,
      });
      dispatch(updateFileScanStatus(fileId, true));
      this.runSceneDetection(fileId, filePath, useRatio, undefined, sheetId, file.transformObject);
    });

    ipcRenderer.on('receive-some-scenes-from-sceneQueue', (event, someScenes) => {
      const { requestIdleCallbackForScenesHandle } = this.state;

      // log.debug(someScenes);
      if (someScenes.length > 0) {
        // add scenes in reveres as they are stored inverse in the queue
        dispatch(addScenesWithoutCapturingThumbs(someScenes.reverse()));
      }

      // schedule the next one until scan is done and requestIdleCallback is cancelled
      if (requestIdleCallbackForScenesHandle !== undefined) {
        const newRequestIdleCallbackHandle = window.requestIdleCallback(this.pullScenesFromOpencvWorker);
        this.setState({
          requestIdleCallbackForScenesHandle: newRequestIdleCallbackHandle,
        });
        log.debug('now I requestIdleCallbackForScenes');
      } else {
        log.debug('requestIdleCallback already cancelled. no new requestIdleCallbackForScenes will be started.');
      }
    });

    ipcRenderer.on(
      'receive-find-face',
      (event, fileId, sheetId, parentSheetId, frameNumber, faceIdOfOrigin, foundFrames) => {
        const { files, sheetsByFileId } = this.props;
        const { sheetsToUpdate } = this.state;
        console.log(foundFrames);

        const theFile = getFile(files, fileId);

        const frameNumberArray = foundFrames.map(frame => frame.frameNumber);
        const faceIdArray = getFaceIdArrayFromThumbs(foundFrames);

        // get thumbs
        dispatch(addNewThumbsWithOrder(theFile, sheetId, frameNumberArray, settings.defaultCachedFramesSize));
        sheetsToUpdate.push({
          fileId,
          sheetId,
          status: 'addFaceData',
          payload: {
            faceScanArray: foundFrames,
            sortMethod: SORT_METHOD.DISTTOORIGIN,
            optionalSortProperties: {
              faceIdOfOrigin,
            },
          },
        });
        const parentSheetName = getSheetName(sheetsByFileId, fileId, parentSheetId);
        dispatch(updateSheetName(fileId, sheetId, `${parentSheetName} face in ${pad(frameNumber, 4)}`)); // set name on file
        // dispatch(updateSheetCounter(fileId));
        dispatch(updateSheetType(fileId, sheetId, SHEET_TYPE.FACES));

        // set filter
        this.onUpdateSheetFilter(
          {
            [FILTER_METHOD.FACEID]: {
              enabled: true,
              faceIdOfOrigin,
              frameNumberOfOrigin: frameNumber,
              faceIdArray,
            },
          },
          fileId,
          sheetId,
        );

        // update columnCount
        this.optimiseGridLayout(fileId, sheetId, frameNumberArray.length);

        dispatch(updateSheetParent(fileId, sheetId, parentSheetId));

        dispatch(updateSheetView(fileId, sheetId, SHEET_VIEW.GRIDVIEW));
        dispatch(setCurrentSheetId(sheetId));
      },
    );

    ipcRenderer.on('start-requestIdleCallback-for-sceneQueue', event => {
      const { requestIdleCallbackForScenesHandle } = this.state;

      // start requestIdleCallback until it is cancelled
      if (requestIdleCallbackForScenesHandle === undefined) {
        const newRequestIdleCallbackHandle = window.requestIdleCallback(this.pullScenesFromOpencvWorker);
        this.setState({
          requestIdleCallbackForScenesHandle: newRequestIdleCallbackHandle,
        });
        log.debug('now I requestIdleCallbackForScenes');
      } else {
        log.debug('requestIdleCallbackForScenes already running. no new requestIdleCallbackForScenes will be started.');
      }
    });

    ipcRenderer.on('received-saved-file', (event, id, path, isSingleThumb = false) => {
      const { settings } = this.props;
      const { defaultOpenFileExplorerAfterSaving } = settings;

      // ignore when saved file event was triggered from saving a single thumb
      if (!isSingleThumb) {
        if (this.state.savingMoviePrint) {
          setTimeout(this.setState({ savingMoviePrint: false }), 1000); // adding timeout to prevent clicking multiple times
          // open file explorer if checked
          if (defaultOpenFileExplorerAfterSaving) {
            this.onOpenFileExplorer(path);
          }
        } else if (this.state.savingAllMoviePrints) {
          // check if the sheet which was saved has been printing, then set status to done
          if (this.state.sheetsToPrint.findIndex(item => item.status === 'printing') > -1) {
            // state should be immutable, therefor
            const sheetsToPrint = this.state.sheetsToPrint.map(item => {
              if (item.status !== 'printing') {
                // This isn't the item we care about - keep it as-is
                return item;
              }
              // Otherwise, this is the one we want - return an updated value
              return {
                ...item,
                status: 'done',
              };
            });
            log.debug(sheetsToPrint);
            this.setState({
              sheetsToPrint,
            });
            // check if all files have been printed, then set savingAllMoviePrints to false
            if (
              this.state.sheetsToPrint.filter(item => item.status === 'done').length ===
              this.state.sheetsToPrint.filter(item => item.status !== 'undefined').length
            ) {
              this.setState({ savingAllMoviePrints: false });

              // open file explorer if checked
              if (defaultOpenFileExplorerAfterSaving) {
                this.onOpenFileExplorer(path);
              }
            }
          }
        }
      }

      log.debug(`Saved file: ${path}`);
    });

    ipcRenderer.on('received-saved-file-error', (event, message) => {
      this.showMessage(message, 5000, 'error');
      this.setState({
        savingMoviePrint: false,
        savingAllMoviePrints: false,
        ...(platformRuntime.kind === 'native' && { nativeExportData: undefined }),
      });
      log.error(`Saved file error: ${message}`);
    });

    ipcRenderer.on('send-zoom-level', (event, value) => {
      this.onChangeDefaultZoomLevel(value);
    });

    document.addEventListener('keydown', this.handleKeyPress);
    document.addEventListener('keyup', this.handleKeyUp);

    this.updatecontainerWidthAndHeight();
    window.addEventListener('resize', this.updatecontainerWidthAndHeight);

    log.debug('App.js reports: componentDidMount');
    platformRuntime
      .appInfo()
      .then(appInfo => {
        this.setState({ appInfo });
        log.debug(`Operating system: ${appInfo.platform}-${appInfo.systemVersion || 'unknown'}`);
        log.debug(`App version: ${appInfo.name}-${appInfo.version}`);
        log.debug(`Runtime architecture: ${appInfo.architecture}`);
      })
      .catch(error => log.error(error));

    // Check stored movie paths without blocking WKWebView. The Electron path
    // keeps its original synchronous check; the native host queries FileManager.
    if (files.length > 0) {
      if (platformRuntime.kind === 'native') {
        this.nativeFileAvailabilityPromise = Promise.all(files.map(item =>
          platformRuntime.getFileInfo(item.path).then(info => ({
            id: item.id,
            exists: info !== null && info !== undefined,
          }))
        ))
          .then(results => {
            const availableIds = new Set(results.filter(result => result.exists).map(result => result.id));
            results.forEach(result => {
              const storedFile = files.find(item => item.id === result.id);
              if (!result.exists || (storedFile && storedFile.fileMissingStatus === true)) {
                dispatch(updateFileMissingStatus(result.id, !result.exists));
              }
            });
            return files.filter(item => availableIds.has(item.id));
          });
        this.nativeFileAvailabilityPromise.catch(error => {
          log.error('Could not verify stored movie files:', error);
        });
      } else {
        files.forEach(item => {
          if (doesFileFolderExist(item.path) === false) {
            console.log(item.path);
            dispatch(updateFileMissingStatus(item.id, true));
          }
        });
      }
    }

    // load opencvVideo for scrub and playerView
    if (getObjectProperty(() => file.path)) {
      try {
        this.setState({
          opencvVideo: platformRuntime.kind === 'electron' ? new opencv.VideoCapture(file.path) : undefined,
        });
      } catch (e) {
        log.error(e);
      }
    }

    if (platformRuntime.kind === 'native') {
      // Restore IndexedDB rows before opening the current movie. Electron's
      // Chromium cache is separate from the WKWebView cache used by this app.
      this.nativeRestoringThumbnailCache = true;
      this.loadNativeCachedObjectUrls()
        .then(() => this.restoreNativeThumbnailCache())
        .catch(error => {
          log.error('Could not restore the native thumbnail cache:', error);
        })
        .then(() => {
          const activeFile = this.props.file;
          if (activeFile && activeFile.id && activeFile.path && activeFile.fileMissingStatus !== true) {
            return platformRuntime.openMediaSession(activeFile.id, activeFile.path);
          }
          return undefined;
        })
        .catch(error => {
          log.error('Could not open the active movie in the native media engine:', error);
        })
        .finally(() => {
          this.nativeRestoringThumbnailCache = false;
        });
    } else {
      // get objecturls from all frames in imagedb
      ipcRenderer.send('message-from-mainWindow-to-databaseWorkerWindow', 'get-arrayOfObjectUrls');
    }
  }

  componentDidUpdate(prevProps, prevState) {
    // log.debug('App.js componentDidUpdate');
    const { dispatch } = this.props;
    const { filesToLoad, sheetsToPrint, sheetsToUpdate } = this.state;
    const { files, file, settings, sheetsByFileId, visibilitySettings } = this.props;
    const {
      defaultMoviePrintWidth,
      defaultPaperAspectRatioInv,
      defaultEmbedFilePath,
      defaultEmbedFrameNumbers,
    } = settings;
    const { visibilityFilter } = visibilitySettings;

    if (filesToLoad.length !== 0 && prevState.filesToLoad.length !== filesToLoad.length) {
      if (platformRuntime.kind === 'native') {
        const firstFile = filesToLoad[0];
        this.loadNativeMovie(firstFile.id, firstFile.path, firstFile.posterFrameId);
      } else {
        ipcRenderer.send(
          'message-from-mainWindow-to-opencvWorkerWindow',
          'send-get-file-details',
          filesToLoad[0].id,
          filesToLoad[0].path,
          filesToLoad[0].posterFrameId,
        );
      }
    }

    if (
      platformRuntime.kind === 'native' &&
      getObjectProperty(() => file.id) &&
      getObjectProperty(() => file.path) &&
      getObjectProperty(() => prevProps.file.id) !== file.id &&
      !filesToLoad.some(item => item.id === file.id) &&
      !this.nativeRestoringThumbnailCache
    ) {
      if (getObjectProperty(() => prevProps.file.id)) {
        platformRuntime.closeMediaSession(prevProps.file.id).catch(error => log.error(error));
      }
      platformRuntime.openMediaSession(file.id, file.path).catch(error => {
        log.error('Could not open the selected movie in the native media engine:', error);
      });
    }

    // check if all files have been initially loaded (have gotten file details like frameCount)
    console.log(filesToLoad);
    if (filesToLoad.length === 0) {
      // run if there was a change in the sheetsToPrint array
      if (sheetsToPrint.length !== 0) {
        const filesToUpdateStatus = [];
        // run if there is a sheet which needsThumbs, but not if there is one already gettingThumbs
        if (
          sheetsToPrint.findIndex(item => item.status === 'gettingThumbs') === -1 &&
          sheetsToPrint.findIndex(item => item.status === 'needsThumbs') > -1
        ) {
          // log.debug(sheetsToPrint);
          const sheetToGetThumbsFor = sheetsToPrint.find(item => item.status === 'needsThumbs');
          // log.debug(sheetToGetThumbsFor);
          const tempFile = getFile(files, sheetToGetThumbsFor.fileId);
          // log.debug(tempFile);

          // check if file could be found within files to cover the following case
          // files who could be added to the filelist, but then could not be read by opencv get removed again from the FileList
          if (tempFile !== undefined) {
            this.getThumbsForFile(sheetToGetThumbsFor.fileId, sheetToGetThumbsFor.sheetId);
            dispatch(
              updateSheetName(
                sheetToGetThumbsFor.fileId,
                sheetToGetThumbsFor.sheetId,
                getNewSheetName(getSheetCount(files, sheetToGetThumbsFor.fileId)),
              ),
            );
            dispatch(updateSheetCounter(sheetToGetThumbsFor.fileId));
            dispatch(updateSheetType(sheetToGetThumbsFor.fileId, sheetToGetThumbsFor.sheetId, SHEET_TYPE.INTERVAL));
            dispatch(updateSheetView(sheetToGetThumbsFor.fileId, sheetToGetThumbsFor.sheetId, SHEET_VIEW.GRIDVIEW));
            filesToUpdateStatus.push({
              fileId: sheetToGetThumbsFor.fileId,
              sheetId: sheetToGetThumbsFor.sheetId,
              status: 'gettingThumbs',
            });
          } else {
            // status of file which could not be found gets set to undefined
            filesToUpdateStatus.push({
              fileId: sheetToGetThumbsFor.fileId,
              sheetId: sheetToGetThumbsFor.sheetId,
              status: 'undefined',
            });
          }
          // log.debug(filesToUpdateStatus);
        }

        // run if there is a file readyForPrinting, but not if there is one already printing
        if (
          sheetsToPrint.findIndex(item => item.status === 'printing') === -1 &&
          sheetsToPrint.findIndex(item => item.status === 'readyForPrinting') > -1 &&
          (platformRuntime.kind !== 'native' || this.state.nativeExportData === undefined)
        ) {
          // log.debug(sheetsToPrint);
          const sheetToPrint = sheetsToPrint.find(item => item.status === 'readyForPrinting');

          // get sheet to print
          const sheet = getSheet(sheetsByFileId, sheetToPrint.fileId, sheetToPrint.sheetId);

          // define what sheetView to print depending on type
          const { sheetView } = sheet;

          // get file to print
          const tempFile = getFile(files, sheetToPrint.fileId);

          // get scenes to print
          let tempScenes;
          if (
            sheetView === SHEET_VIEW.TIMELINEVIEW &&
            sheetsByFileId[sheetToPrint.fileId] !== undefined &&
            sheetsByFileId[sheetToPrint.fileId][sheetToPrint.sheetId] !== undefined
          ) {
            tempScenes = getVisibleThumbs(
              sheetsByFileId[sheetToPrint.fileId][sheetToPrint.sheetId].sceneArray,
              visibilitySettings.visibilityFilter,
            );
          }

          const secondsPerRow = getSecondsPerRow(sheetsByFileId, sheetToPrint.fileId, sheetToPrint.sheetId, settings);

          const scaleValueObject = getScaleValueObject(
            tempFile,
            settings,
            visibilitySettings,
            getColumnCount(sheetsByFileId, sheetToPrint.fileId, sheetToPrint.sheetId, settings),
            file.thumbCount,
            defaultMoviePrintWidth,
            sheetView === SHEET_VIEW.TIMELINEVIEW ? defaultMoviePrintWidth * defaultPaperAspectRatioInv : undefined,
            1,
            undefined,
            true,
            tempScenes,
            secondsPerRow,
          );
          // console.log(scaleValueObject);
          const dataToEmbed = prepareDataToExportOrEmbed(
            tempFile,
            sheet,
            visibilitySettings,
            defaultEmbedFilePath,
            defaultEmbedFrameNumbers,
          );

          const dataToSend = {
            elementId: sheetView !== SHEET_VIEW.TIMELINEVIEW ? 'ThumbGrid' : 'SceneGrid',
            file: tempFile,
            sheetId: sheetToPrint.sheetId,
            moviePrintWidth: defaultMoviePrintWidth,
            settings,
            sheet,
            visibilityFilter,
            scaleValueObject,
            scenes: tempScenes,
            secondsPerRow,
            dataToEmbed,
          };

          filesToUpdateStatus.push({
            fileId: sheetToPrint.fileId,
            sheetId: sheetToPrint.sheetId,
            status: 'printing',
          });
          // console.log(filesToUpdateStatus);
          // console.log(dataToSend);
          if (platformRuntime.kind === 'native') {
            // Batch completion is tracked by the saved-file event. Keep
            // savingMoviePrint false so that event follows the original
            // save-all branch and marks this sheet as done.
            this.setState({ nativeExportData: dataToSend });
          } else {
            ipcRenderer.send('message-from-mainWindow-to-workerWindow', 'action-save-MoviePrint', dataToSend);
          }
        }

        // only update sheetsToPrint if there is any update
        if (filesToUpdateStatus.length !== 0) {
          const newSheetsToPrint = sheetsToPrint.map(el => {
            const found = filesToUpdateStatus.find(s => s.sheetId === el.sheetId);
            if (found) {
              return Object.assign(el, found);
            }
            return el;
          });
          this.setState({
            sheetsToPrint: newSheetsToPrint,
          });
        }
      }
    }

    // run if there was a change in the sheetsToUpdate array
    if (sheetsToUpdate.length !== 0) {
      const copyOfSheetsToUpdate = sheetsToUpdate.slice();
      // read the first item
      const { fileId: myFileId, sheetId: mySheetId, status: myStatus, payload: myPayload } = copyOfSheetsToUpdate[0];
      const thumbCount = getThumbsCount(
        sheetsByFileId,
        myFileId,
        mySheetId,
        settings,
        visibilitySettings.visibilityFilter,
        true,
      );
      if (thumbCount !== 0) {
        if (myStatus === 'addFaceData') {
          this.addFaceData(myFileId, mySheetId, myPayload);
          // remove the first item
          copyOfSheetsToUpdate.shift();
          this.setState({
            sheetsToUpdate: copyOfSheetsToUpdate,
          });
        }
      }
    }

    // updatecontainerWidthAndHeight checks if the containerWidth or height has changed
    // and if so calls updateScaleValue
    this.updatecontainerWidthAndHeight();

    // update scaleValue when these parameters change
    if (
      (prevProps.file === undefined || this.props.file === undefined
        ? false
        : prevProps.file.width !== this.props.file.width) ||
      (prevProps.file === undefined || this.props.file === undefined
        ? false
        : prevProps.file.height !== this.props.file.height) ||
      prevProps.settings.defaultThumbnailScale !== this.props.settings.defaultThumbnailScale ||
      prevProps.settings.defaultMoviePrintWidth !== this.props.settings.defaultMoviePrintWidth ||
      prevProps.settings.defaultMarginRatio !== this.props.settings.defaultMarginRatio ||
      prevProps.settings.defaultTimelineViewSecondsPerRow !== this.props.settings.defaultTimelineViewSecondsPerRow ||
      prevProps.settings.defaultTimelineViewMinDisplaySceneLengthInFrames !==
        this.props.settings.defaultTimelineViewMinDisplaySceneLengthInFrames ||
      prevProps.settings.defaultTimelineViewWidthScale !== this.props.settings.defaultTimelineViewWidthScale ||
      (prevProps.scenes ? prevProps.scenes.length !== this.props.scenes.length : false) ||
      prevProps.settings.defaultShowHeader !== this.props.settings.defaultShowHeader ||
      prevProps.settings.defaultShowPathInHeader !== this.props.settings.defaultShowPathInHeader ||
      prevProps.settings.defaultShowDetailsInHeader !== this.props.settings.defaultShowDetailsInHeader ||
      prevProps.settings.defaultShowTimelineInHeader !== this.props.settings.defaultShowTimelineInHeader ||
      prevProps.settings.defaultRoundedCorners !== this.props.settings.defaultRoundedCorners ||
      prevProps.settings.defaultShowPaperPreview !== this.props.settings.defaultShowPaperPreview ||
      prevProps.settings.defaultPaperAspectRatioInv !== this.props.settings.defaultPaperAspectRatioInv ||
      prevProps.visibilitySettings.defaultView !== this.props.visibilitySettings.defaultView ||
      prevProps.visibilitySettings.defaultSheetView !== this.props.visibilitySettings.defaultSheetView ||
      prevProps.visibilitySettings.defaultZoomLevel !== this.props.visibilitySettings.defaultZoomLevel ||
      prevState.secondsPerRowTemp !== this.state.secondsPerRowTemp ||
      prevState.columnCountTemp !== this.state.columnCountTemp ||
      prevState.thumbCountTemp !== this.state.thumbCountTemp ||
      prevState.columnCount !== this.state.columnCount ||
      prevState.thumbCount !== this.state.thumbCount
    ) {
      this.updateScaleValue();
    }

    // Replace cached frames after a transform edit.
    if (
      this.state.fileIdToBeRecaptured !== undefined &&
      prevState.fileIdToBeRecaptured !== this.state.fileIdToBeRecaptured
    ) {
      const fileId = this.state.fileIdToBeRecaptured;
      if (platformRuntime.kind === 'native') {
        this.recaptureNativeFileCache(fileId);
      } else {
        ipcRenderer.send(
          'message-from-mainWindow-to-opencvWorkerWindow',
          'recapture-frames',
          files,
          sheetsByFileId,
          settings.defaultCachedFramesSize,
          fileId,
        );
      }
      this.setState({ fileIdToBeRecaptured: undefined });
    }

    // Capture cache entries after a movie replacement/new source path.
    if (this.state.fileIdToBeCaptured !== undefined && prevState.fileIdToBeCaptured !== this.state.fileIdToBeCaptured) {
      const fileId = this.state.fileIdToBeCaptured;
      if (platformRuntime.kind === 'native') {
        this.recaptureNativeFileCache(fileId);
      } else {
        ipcRenderer.send(
          'message-from-mainWindow-to-opencvWorkerWindow',
          'recapture-frames',
          files,
          sheetsByFileId,
          settings.defaultCachedFramesSize,
          fileId,
          false, // onlyReplace
        );
      }
      this.setState({ fileIdToBeCaptured: undefined });
    }
  }

  componentWillUnmount() {
    if (platformRuntime.kind === 'native') {
      [this.unsubscribeNativeFileDrop, this.unsubscribeNativeFileDragEntered, this.unsubscribeNativeFileDragExited]
        .filter(unsubscribe => typeof unsubscribe === 'function')
        .forEach(unsubscribe => unsubscribe());
      platformRuntime.closeAllMediaSessions().catch(error => log.error(error));
    }
    const { dispatch } = this.props;

    document.removeEventListener('keydown', this.handleKeyPress);
    document.removeEventListener('keyup', this.handleKeyUp);

    window.removeEventListener('resize', this.updatecontainerWidthAndHeight);

    // The native database connection is owned by the Swift host. Electron keeps
    // the original renderer connection and closes it when this component unmounts.
    if (moviePrintDB) {
      moviePrintDB.close(err => {
        if (err) {
          log.error(err.message);
          return console.error(err.message);
        }
        console.log('Close the database connection.');
        log.debug('Close the database connection.');
      });
    }
  }

  handleKeyPress(event) {
    // you may also add a filter here to skip keys, that do not have an effect for your app
    // this.props.keyPressAction(event.keyCode);

    // only listen to key events when feedback form is not shown
    if (!this.state.showFeedbackForm && event.target.tagName !== 'INPUT') {
      const { dispatch } = this.props;
      const {
        currentFileId,
        currentSheetId,
        currentSheetType,
        file,
        settings,
        sheetsByFileId,
        visibilitySettings,
      } = this.props;

      if (event) {
        switch (event.which) {
          case 32: // press 'space bar'
            if (visibilitySettings.defaultView === VIEW.PLAYERVIEW && currentSheetType === SHEET_TYPE.SCENES) {
              this.setOrToggleDefaultSheetView();
            }
            break;
          case 49: // press 1
            this.toggleMovielist();
            break;
          case 50: // press 2
            if (visibilitySettings.defaultView === VIEW.STANDARDVIEW) {
              this.onSetViewClick(VIEW.PLAYERVIEW);
            } else {
              this.onSetViewClick(VIEW.STANDARDVIEW);
            }
            break;
          case 51: // press 3
            if (visibilitySettings.showSettings) {
              this.onCancelClick();
            } else {
              this.showSettings();
            }
            break;
          case 52: // press '4'
            break;
          case 53: // press '5'
            break;
          case 54: // press '6'
            break;
          case 55: // press '7'
            break;
          case 56: // press '8'
            break;
          case 65: // press 'a'
            this.openMoviesDialog();
            break;
          case 67: // press 'c' - Careful!!! might also be triggered when doing reset application Shift+Alt+Command+C
            // this.recaptureAllFrames();
            break;
          case 68: // press 'd'
            break;
          case 69: // press 'e'
            break;
          case 70: // press 'f'
            if (currentFileId) {
              this.onToggleDetectionChart();
            }
            break;
          case 71: // press 'g'
            this.toggleSheetView(currentFileId, currentSheetId);
            break;
          case 77: // press 'm'
            this.onSaveMoviePrint();
            break;
          case 80: // press 'p'
            break;
          case 81: // press 'q'
            // // display toast and set toastId to fileId
            // toast(({ closeToast }) => (
            //   <div>
            //       This is a test toast
            //       <Button
            //         compact
            //         floated='right'
            //         content='Cancel'
            //         onClick={() => {
            //           closeToast();
            //         }}
            //       />
            //   </div>
            // ), {
            //   className: `${stylesPop.toast} ${stylesPop.toastInfo}`,
            //   hideProgressBar: false,
            //   autoClose: 100000,
            //   closeButton: false,
            //   closeOnClick: false,
            // });
            break;
          case 83: // press 's'
            break;
          default:
        }
        this.setState({
          keyObject: {
            shiftKey: event.shiftKey,
            altKey: event.altKey,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            which: event.which,
          },
        });
      }
    }
  }

  async onFinishedGettingFaces(fileId, sheetId, detectionArray, faceSortMethod, updateSheet = false) {
    const { sheetsToUpdate } = this.state;
    const { dispatch, files, settings, sheetsByFileId, visibilitySettings } = this.props;
    console.log(detectionArray);
    console.log(faceSortMethod);
    console.log(sheetId);
    const file = getFile(files, fileId);
    let thumbCount = getThumbsCount(
      sheetsByFileId,
      fileId,
      sheetId,
      settings,
      visibilitySettings.visibilityFilter,
      true,
    );
    console.log(thumbCount);

    this.setState({
      fileScanRunning: false,
    });

    if (detectionArray.length === 0 && thumbCount === 0) {
      // dispatch(deleteSheets(fileId, sheetId));
      log.info('No faces detected!');
      toast('No faces detected!', {
        className: `${stylesPop.toast}`,
        autoClose: 10000,
        closeButton: true,
        closeOnClick: true,
      });
    } else {
      // add new thumbs
      // only addThumbs if there are new thumbs and if the sheet should not just be updated
      if (detectionArray.length !== 0 && !updateSheet) {
        const frameNumberArrayFromFaceDetection = detectionArray
          .filter(item => item.faceCount !== 0)
          .map(item => item.frameNumber);
        await dispatch(addThumbs(file, sheetId, frameNumberArrayFromFaceDetection));

        // update thumbCount

        thumbCount += frameNumberArrayFromFaceDetection.length;
        console.log(thumbCount);
      }

      const faceScanArray = await this.getFaceData(fileId, sheetId);

      sheetsToUpdate.push({
        fileId,
        sheetId,
        status: 'addFaceData',
        payload: {
          faceScanArray,
          sortMethod: faceSortMethod,
        },
      });

      this.optimiseGridLayout(fileId, sheetId, thumbCount);
    }
  }

  optimiseGridLayout(fileId = undefined, sheetId = undefined, thumbCountOverride = undefined) {
    const { currentFileId, currentSheetId, dispatch, settings, sheetsByFileId, visibilitySettings } = this.props;

    const noDefault = true;
    const theFileId = fileId || currentFileId;
    const theSheetId = sheetId || currentSheetId;
    const thumbCount =
      thumbCountOverride ||
      getThumbsCount(sheetsByFileId, theFileId, theSheetId, settings, visibilitySettings.visibilityFilter, noDefault);
    const newSheetColumnCount = Math.ceil(Math.sqrt(Math.max(1, thumbCount)));
    // updateSheetColumnCount
    dispatch(updateSheetColumnCount(theFileId, theSheetId, newSheetColumnCount));
    this.setState({ columnCountTemp: newSheetColumnCount });
  }

  /* eslint class-methods-use-this: off */
  showMessage(message, time, status = 'info', toastId = undefined) {
    toast(message, {
      className: `${stylesPop.toast} ${status === 'info' ? stylesPop.toastInfo : ''}  ${
        status === 'error' ? stylesPop.toastError : ''
      }  ${status === 'success' ? stylesPop.toastSuccess : ''}`,
      autoClose: time,
      toastId,
      closeOnClick: status !== 'error',
    });
  }

  /* eslint class-methods-use-this: off */
  updateMessage(message, time, status = 'info', toastId) {
    toast.update(toastId, {
      render: message,
      className: `${stylesPop.toast} ${status === 'info' ? stylesPop.toastInfo : ''}  ${
        status === 'error' ? stylesPop.toastError : ''
      }  ${status === 'success' ? stylesPop.toastSuccess : ''}`,
      autoClose: time,
      closeOnClick: status !== 'error',
    });
  }

  recaptureNativeFileCache = async fileId => {
    const { files, settings, sheetsByFileId, currentFileId } = this.props;
    const file = files.find(item => item.id === fileId);
    if (!file) {
      log.error('Cannot refresh MoviePrint cache for an unknown file:', fileId);
      return;
    }

    const toastId = uuidV4();
    this.showMessage('Updating frame cache', false, 'info', toastId);
    try {
      const result = await recaptureNativeFrames({
        files: [file],
        sheetsByFileId: { [fileId]: sheetsByFileId[fileId] || {} },
        frameSize: settings.defaultCachedFramesSize,
        platformRuntime,
        imageDB,
        activeFileId: currentFileId,
        defaultTransformObject: TRANSFORMOBJECT_INIT,
      });

      this.setState(state => {
        const objectUrlObjects = { ...state.objectUrlObjects };
        Object.entries(result.objectUrlsByFrameId).forEach(([frameId, objectUrl]) => {
          if (objectUrlObjects[frameId] && objectUrlObjects[frameId] !== objectUrl) {
            window.URL.revokeObjectURL(objectUrlObjects[frameId]);
          }
          objectUrlObjects[frameId] = objectUrl;
        });
        return { objectUrlObjects };
      });

      const summary = result.failedFiles.length > 0
        ? 'Updated ' + result.capturedCount + ' frame(s); ' + result.failedFiles.length + ' movie(s) could not be refreshed.'
        : 'Finished updating frame cache (' + result.capturedCount + ' frame(s)).';
      this.updateMessage(
        summary,
        5000,
        result.failedFiles.length > 0 ? 'error' : 'success',
        toastId,
      );
      result.failedFiles.forEach(item => {
        log.error('Could not recapture ' + item.fileName + ': ' + item.message);
      });
      return result;
    } catch (error) {
      log.error('Could not refresh the native MoviePrint frame cache:', error);
      this.updateMessage(
        error.message || 'Could not update frame cache.',
        5000,
        'error',
        toastId,
      );
      return undefined;
    }
  };

  recaptureAllFrames() {
    const { files, settings, sheetsByFileId, currentFileId } = this.props;

    if (platformRuntime.kind === 'native') {
      const toastId = uuidV4();
      this.showMessage('Updating frame cache', false, 'info', toastId);
      recaptureNativeFrames({
        files,
        sheetsByFileId,
        frameSize: settings.defaultCachedFramesSize,
        platformRuntime,
        imageDB,
        activeFileId: currentFileId,
        defaultTransformObject: TRANSFORMOBJECT_INIT,
        onProgress: ({ processedFileCount, totalFiles }) => {
          this.updateMessage(`Updating frame cache (${processedFileCount}/${totalFiles})`, false, 'info', toastId);
        },
      })
        .then(result => {
          this.setState(state => {
            const objectUrlObjects = { ...state.objectUrlObjects };
            Object.entries(result.objectUrlsByFrameId).forEach(([frameId, objectUrl]) => {
              if (objectUrlObjects[frameId]) {
                window.URL.revokeObjectURL(objectUrlObjects[frameId]);
              }
              objectUrlObjects[frameId] = objectUrl;
            });
            return { objectUrlObjects };
          });
          const summary = result.failedFiles.length > 0
            ? `Updated ${result.capturedCount} frame(s); ${result.failedFiles.length} movie(s) could not be refreshed.`
            : `Finished updating frame cache (${result.capturedCount} frame(s)).`;
          this.updateMessage(summary, 5000, result.failedFiles.length > 0 ? 'error' : 'success', toastId);
          result.failedFiles.forEach(item => log.error(`Could not recapture ${item.fileName}: ${item.message}`));
        })
        .catch(error => {
          log.error('Could not recapture the native MoviePrint frame cache:', error);
          this.updateMessage(error.message || 'Could not update frame cache.', 5000, 'error', toastId);
        });
      return;
    }

    // Keep the original Electron worker behaviour unchanged.
    this.setState({ objectUrlObjects: {} });
    ipcRenderer.send(
      'message-from-mainWindow-to-opencvWorkerWindow',
      'recapture-frames',
      files,
      sheetsByFileId,
      settings.defaultCachedFramesSize,
    );
  }

  handleKeyUp(event) {
    if (event) {
      this.setState({
        keyObject: {
          shiftKey: false,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
          which: undefined,
        },
      });
    }
  }


  restoreNativeThumbnailCache = async () => {
    const { files, settings, sheetsByFileId } = this.props;
    let availableFiles = files.filter(file => file.fileMissingStatus !== true);
    if (this.nativeFileAvailabilityPromise) {
      try {
        availableFiles = await this.nativeFileAvailabilityPromise;
      } catch (error) {
        log.error('Could not verify movie availability before thumbnail restoration:', error);
      }
    }

    if (availableFiles.length === 0) {
      return { requestedCount: 0, capturedCount: 0, emptyCount: 0, failedFiles: [] };
    }

    const toastId = uuidV4();
    this.showMessage('Restoring saved thumbnail cache', false, 'info', toastId);
    try {
      const result = await recaptureNativeFrames({
        files: availableFiles,
        sheetsByFileId,
        frameSize: settings.defaultCachedFramesSize,
        platformRuntime,
        imageDB,
        // Close all restoration sessions; componentDidMount opens the active
        // movie once after every missing cache row has been rebuilt.
        activeFileId: undefined,
        defaultTransformObject: TRANSFORMOBJECT_INIT,
        onlyMissing: true,
        onProgress: ({ processedFileCount, totalFiles }) => {
          this.updateMessage(
            'Restoring saved thumbnails (' + processedFileCount + '/' + totalFiles + ')',
            false,
            'info',
            toastId,
          );
        },
      });

      this.setState(state => {
        const objectUrlObjects = { ...state.objectUrlObjects };
        Object.entries(result.objectUrlsByFrameId).forEach(([frameId, objectUrl]) => {
          if (objectUrlObjects[frameId] && objectUrlObjects[frameId] !== objectUrl) {
            window.URL.revokeObjectURL(objectUrlObjects[frameId]);
          }
          objectUrlObjects[frameId] = objectUrl;
        });
        return { objectUrlObjects };
      });

      result.failedFiles.forEach(item => {
        log.error('Could not restore thumbnails for ' + item.fileName + ': ' + item.message);
      });

      if (result.failedFiles.length > 0) {
        this.updateMessage(
          'Restored ' + result.capturedCount + ' thumbnail(s); ' + result.failedFiles.length + ' movie(s) could not be restored.',
          8000,
          'error',
          toastId,
        );
      } else if (result.capturedCount > 0) {
        this.updateMessage(
          'Restored ' + result.capturedCount + ' saved thumbnail(s).',
          5000,
          'success',
          toastId,
        );
      } else {
        toast.dismiss(toastId);
      }
      return result;
    } catch (error) {
      log.error('Could not restore missing native thumbnails:', error);
      this.updateMessage(
        error.message || 'Could not restore the saved thumbnail cache.',
        8000,
        'error',
        toastId,
      );
      return undefined;
    }
  };

  loadNativeCachedObjectUrls = async () => {
    if (!imageDB.isOpen()) {
      await imageDB.open();
    }

    const total = await imageDB.frameList.count();
    const pageSize = 75;
    for (let offset = 0; offset < total; offset += pageSize) {
      const frames = await imageDB.frameList.orderBy('frameId').offset(offset).limit(pageSize).toArray();
      const pageOfUrls = {};
      frames.forEach(frame => {
        if (frame.data) {
          pageOfUrls[frame.frameId] = window.URL.createObjectURL(frame.data);
        }
      });
      if (Object.keys(pageOfUrls).length > 0) {
        this.setState(state => ({
          objectUrlObjects: { ...state.objectUrlObjects, ...pageOfUrls },
        }));
      }
      await new Promise(resolve => window.requestAnimationFrame(resolve));
    }
  };

  loadNativeMovie = async (
    fileId,
    filePath,
    posterFrameId,
    onlyReplace = false,
    onlyImport = false,
    preserveOnFailure = false,
  ) => {
    const { dispatch, settings } = this.props;
    try {
      const metadata = await platformRuntime.openMediaSession(fileId, filePath);
      const posterFrameNumber = Math.max(0, Math.floor(metadata.frameCount / 2));
      const posterFrame = await platformRuntime.readMediaFrame(fileId, posterFrameNumber, {
        useRatio: false,
        frameSize: 0,
        imageFormat: 'jpg',
        jpegQuality: 95,
        transformObject: TRANSFORMOBJECT_INIT,
        useAspectRatio: false,
      });

      if (!posterFrame || !posterFrame.base64) {
        throw new Error('The native media engine did not return a poster frame.');
      }

      const useRatio = posterFrame.frameNumber !== posterFrameNumber;
      let inOutPoints;
      // Match the original worker: skip fade analysis for replacement and import operations.
      if (!onlyReplace && !onlyImport) {
        if (settings.defaultDetectInOutPoint) {
          inOutPoints = await platformRuntime.detectInOutPoints(fileId, useRatio, {
            searchLength: IN_OUT_POINT_SEARCH_LENGTH,
            threshold: IN_OUT_POINT_SEARCH_THRESHOLD,
          });
        } else {
          inOutPoints = {
            fadeInPoint: 0,
            fadeOutPoint: metadata.frameCount - 1,
          };
        }
      }

      const binary = window.atob(posterFrame.base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const blob = new Blob([bytes], { type: posterFrame.mimeType || 'image/jpeg' });
      if (!imageDB.isOpen()) {
        await imageDB.open();
      }
      await imageDB.frameList.put({
        frameId: posterFrameId,
        fileId,
        frameNumber: posterFrame.frameNumber + 1,
        data: blob,
      });

      const posterObjectUrl = window.URL.createObjectURL(blob);
      const previousPosterObjectUrl = this.state.objectUrlObjects[posterFrameId];
      this.setState(state => ({
        objectUrlObjects: {
          ...state.objectUrlObjects,
          [posterFrameId]: posterObjectUrl,
        },
      }), () => {
        if (previousPosterObjectUrl && previousPosterObjectUrl !== posterObjectUrl) {
          window.URL.revokeObjectURL(previousPosterObjectUrl);
        }
      });

      // Commit the new source metadata only after the video and poster were decoded.
      dispatch(
        updateFileDetails(
          fileId,
          metadata.frameCount,
          metadata.width,
          metadata.height,
          metadata.fps,
          metadata.fourCC,
        ),
      );
      dispatch(updateFileDetailUseRatio(fileId, useRatio));
      if (inOutPoints) {
        dispatch(updateInOutPoint(fileId, inOutPoints.fadeInPoint, inOutPoints.fadeOutPoint));
      }

      if (!onlyReplace || !onlyImport) {
        const queuedFile = this.state.filesToLoad.find(item => item.id === fileId);
        if (queuedFile) {
          this.setState(state => ({
            filesToLoad: state.filesToLoad.filter(item => item.id !== fileId),
            loadingFirstFile: false,
          }), () => {
            if (queuedFile.displayMe) {
              this.onAddIntervalSheetClick(fileId);
            }
          });
        }
      }
      return true;
    } catch (error) {
      log.error('Could not load movie through the native media engine:', error);
      this.showMessage(
        'Could not load movie: ' + (error.message || error),
        5000,
        'error',
      );
      await platformRuntime.closeMediaSession(fileId).catch(closeError => log.error(closeError));
      if (preserveOnFailure) {
        return false;
      }
      dispatch(removeMovieListItem(fileId));
      this.setState(state => ({
        filesToLoad: state.filesToLoad.filter(item => item.id !== fileId),
        loadingFirstFile: false,
      }));
      return false;
    }
  };

  onDragEnter() {
    this.setState({
      dropzoneActive: true,
    });
  }

  onDragLeave() {
    this.setState({
      dropzoneActive: false,
    });
  }

  onDrop(droppedFiles) {
    const { dispatch, files } = this.props;

    // when user presses alt key on drop then clear list and add movies
    const clearList = this.state.keyObject.altKey;
    this.setState({
      dropzoneActive: false,
      loadingFirstFile: true,
    });
    log.debug('Files where dropped');
    log.debug(droppedFiles);
    // file match needs to be in sync with addMoviesToList() and accept !!!
    if (Array.from(droppedFiles).some(file => file.type.match('video.*') || file.name.match(/.divx|.mkv|.ogg|.VOB/i))) {
      dispatch(setDefaultSheetView(SHEET_VIEW.GRIDVIEW));
      dispatch(addMoviesToList(droppedFiles, clearList))
        .then(response => {
          // add a property to first movie indicating that it should be displayed when ready
          response[0].displayMe = true;

          // add newly dropped files to filesToLoad
          this.setState(state => {
            const addedToFilesToLoad = [...state.filesToLoad, ...response];
            return {
              filesToLoad: addedToFilesToLoad,
            };
          });

          if (clearList) {
            this.setState({
              objectUrlObjects: {}, // clear objectUrlObjects
            });
          }
          log.debug(response);
          // showMovielist if more than one movie
          if (response.length > 1 || (!clearList && files !== undefined && files.length > 0)) {
            dispatch(showMovielist());
          }
          return response;
        })
        .catch(error => {
          log.error(error);
        });
    }
    return false;
  }

  checkForUpdates() {
    this.setState({
      isCheckingForUpdates: true,
    });

    const latestReleaseRequest = axios
      .get(URL_GITHUB_LATEST_RELEASE_API, { timeout: 15000 })
      .catch(error => {
        // GitHub returns 404 until the first non-draft, non-prerelease
        // release exists. That is an expected state, not a connection error.
        if (error && error.response && error.response.status === 404) {
          return { data: null };
        }
        throw error;
      });

    Promise.all([latestReleaseRequest, platformRuntime.appInfo()])
      .then(([releaseResponse, appInfo]) => {
        const latestRelease = releaseResponse.data;
        if (!latestRelease) {
          this.showMessage(
            'No MoviePrint releases have been published on GitHub yet.',
            4000,
            'info',
          );
          return;
        }

        const releaseTag = latestRelease.tag_name;
        if (typeof releaseTag !== 'string' || !releaseTag.trim()) {
          throw new Error('GitHub returned a release without a valid version tag.');
        }
        if (!appInfo || typeof appInfo.version !== 'string' || !appInfo.version.trim()) {
          throw new Error('The installed MoviePrint version could not be determined.');
        }

        const latestVersion = releaseTag.trim().replace(/^v/i, '');
        const installedVersion = String(appInfo.version).trim().replace(/^v/i, '');
        const comparison = compareVersions(latestVersion, installedVersion);
        const thisVersion = `v${installedVersion}`;
        const latestVersionLabel = `v${latestVersion}`;

        if (comparison <= 0) {
          this.showMessage(`Your version is up to date: ${thisVersion}`, 3000, 'info');
          return;
        }

        toast(
          ({ closeToast }) => (
            <div>
              A newer MoviePrint release is available on GitHub.<br />
              Installed version: {thisVersion}<br />
              Latest release: {latestVersionLabel}<br />
              <br />
              <Button
                compact
                fluid
                content="Open GitHub Releases"
                onClick={() => {
                  platformRuntime.openExternal(URL_GITHUB_RELEASES_PAGE)
                    .catch(error => log.error('Could not open GitHub Releases:', error));
                  closeToast();
                }}
              />
            </div>
          ),
          {
            className: `${stylesPop.toast} ${stylesPop.toastSuccess}`,
            autoClose: false,
          },
        );
      })
      .catch(error => {
        this.showMessage(
          `There has been an error while checking GitHub for releases:
        ${error && error.message ? error.message : error}`,
          5000,
          'error',
        );
        log.error('GitHub release check failed:', error);
      })
      .then(() => {
        this.setState({
          isCheckingForUpdates: undefined,
        });
      });
  }

  applyMimeTypes(event) {
    this.setState({
      accept: event.target.value,
    });
  }

  updateScaleValue(optionalNewAspectRatioInv = undefined) {
    const { columnCountTemp, thumbCountTemp, containerWidth, containerHeight } = this.state;
    const {
      currentFileId,
      currentSheetId,
      currentSecondsPerRow,
      file,
      scenes,
      settings,
      sheetsByFileId,
      visibilitySettings,
    } = this.props;
    const { defaultZoomLevel = ZOOM_SCALE } = visibilitySettings;

    // log.debug(`inside updateScaleValue and containerWidth: ${this.state.containerWidth}`);
    const scaleValueObject = getScaleValueObject(
      file,
      settings,
      visibilitySettings,
      columnCountTemp,
      thumbCountTemp,
      containerWidth,
      containerHeight,
      SCALE_VALUE_ARRAY[defaultZoomLevel],
      settings.defaultShowPaperPreview,
      undefined,
      scenes,
      currentSecondsPerRow,
      optionalNewAspectRatioInv,
    );
    this.setState({
      scaleValueObject,
    });
  }

  updatecontainerWidthAndHeight() {
    // wrapped in try catch as in a global error case this.siteContent ref is not set
    try {
      // set default values for clientWidth and clientHeight
      // as on start up this.siteContent ref is not set yet
      const { clientWidth = WINDOW_WIDTH, clientHeight = WINDOW_HEIGHT } = this.siteContent;
      const { file, visibilitySettings } = this.props;
      const { containerHeight, containerWidth } = this.state;
      const containerWidthInner =
        clientWidth -
        (visibilitySettings.showMovielist ? 350 : 0) -
        (visibilitySettings.showSettings ? 350 : 0) -
        (file ? 0 : 300); // for startup
      const containerHeightInner = clientHeight - (file ? 0 : 100); // for startup
      if (
        Math.abs(containerHeight - containerHeightInner) > 10 ||
        Math.abs(containerWidth - containerWidthInner) > 10
      ) {
        log.debug(`new container size: ${containerWidthInner}x${containerHeightInner}`);
        this.setState(
          {
            containerHeight: containerHeightInner,
            containerWidth: containerWidthInner,
          },
          () => this.updateScaleValue(),
        );
      }
      return true;
    } catch (e) {
      log.error(e);
      return undefined;
    }
  }

  onDeselectThumbMethod() {
    this.setState({
      selectedThumbsArray: [],
    });
  }

  onSelectThumbMethod(thumbId, frameNumber = undefined) {
    this.setState({
      selectedThumbsArray: [
        {
          thumbId,
        },
      ],
      jumpToFrameNumber: frameNumber,
    });
  }

  showMovielist() {
    const { dispatch } = this.props;
    dispatch(showMovielist());
  }

  hideMovielist() {
    const { dispatch } = this.props;
    dispatch(hideMovielist());
  }

  toggleMovielist() {
    if (this.props.visibilitySettings.showMovielist) {
      this.hideMovielist();
    } else {
      this.showMovielist();
    }
  }

  showSettings() {
    const { dispatch } = this.props;
    const {
      currentFileId,
      currentSheetId,
      currentSecondsPerRow,
      file,
      settings,
      sheetsByFileId,
      visibilitySettings,
    } = this.props;

    dispatch(showSettings());

    const sheetProperties = returnSheetProperties(
      getColumnCount(sheetsByFileId, currentFileId, currentSheetId, settings),
      getThumbsCount(sheetsByFileId, currentFileId, currentSheetId, settings, visibilitySettings.visibilityFilter),
      currentSecondsPerRow,
    );
    this.setState(sheetProperties);
  }

  hideSettings() {
    const { dispatch } = this.props;
    dispatch(hideSettings());
    this.onHideDetectionChart();
  }

  toggleSettings() {
    if (this.props.visibilitySettings.showSettings) {
      this.hideSettings();
    } else {
      this.showSettings();
    }
  }

  onShowAllThumbs() {
    const { currentFileId, currentSheetId, dispatch, settings, sheetsByFileId } = this.props;
    dispatch(showAllThumbs(currentFileId, currentSheetId));
    const noDefault = true;
    const thumbCount = getThumbsCount(
      sheetsByFileId,
      currentFileId,
      currentSheetId,
      settings,
      THUMB_SELECTION.ALL_THUMBS,
      noDefault,
    );
    console.log(thumbCount);
    this.optimiseGridLayout(currentFileId, currentSheetId, thumbCount);
  }

  onHideDetectionChart() {
    this.setState({
      showChart: false,
    });
  }

  onToggleDetectionChart() {
    this.setState({
      showChart: !this.state.showChart,
    });
  }

  onSortSheet(sortMethod, filterRange = undefined, fileId = undefined, sheetId = undefined) {
    const { currentFileId, currentSheetId, dispatch, settings, sheetsByFileId, visibilitySettings } = this.props;
    const { visibilityFilter } = visibilitySettings;

    const theFilterRange = filterRange || visibilityFilter;
    const theFileId = fileId || currentFileId;
    const theSheetId = sheetId || currentSheetId;
    const { thumbsArray } = sheetsByFileId[theFileId][theSheetId];

    const sheetType = getSheetType(sheetsByFileId, theFileId, theSheetId, settings);
    const isFaceType = sheetType === SHEET_TYPE.FACES;

    if (sortMethod !== SORT_METHOD.REVERSE) {
      const baseArray = getVisibleThumbs(thumbsArray, theFilterRange);

      // get sortOrderArray
      const sortOrderArray = sortArray(baseArray, sortMethod);
      // console.log(sortOrderArray);

      // sort thumbs array
      const sortedThumbsArray = sortThumbsArray(thumbsArray, sortOrderArray);

      // update the thumb order
      dispatch(updateOrder(theFileId, theSheetId, sortedThumbsArray));

      // hide other thumbs as filtering could happen
      const frameNumberArray = sortOrderArray.map(item => item.frameNumber);
      dispatch(showThumbsByFrameNumberArray(theFileId, theSheetId, frameNumberArray));

      // change column count for optimisation
      this.optimiseGridLayout(currentFileId, currentSheetId, frameNumberArray.length);

      // add detection information to thumbs
      if (isFaceType) {
        deleteFaceDescriptorFromFaceScanArray(baseArray);
        dispatch(changeAndSortThumbArray(theFileId, theSheetId, baseArray, sortMethod));
      }
    } else {
      // for reverse take all thumbs not just visible ones
      const baseArray = thumbsArray;

      // reverse thumbsArray
      const sortedThumbsArray = baseArray.slice().reverse();

      // update the thumb order
      dispatch(updateOrder(theFileId, theSheetId, sortedThumbsArray));

      // if show all, then unhide all thumbs
      if (theFilterRange === THUMB_SELECTION.ALL_THUMBS) {
        this.onShowAllThumbs();
        // const frameNumberArray = baseArray.map(item => item.frameNumber);
        // dispatch(showThumbsByFrameNumberArray(theFileId, theSheetId, frameNumberArray));
      }
    }
  }

  async onFilterSheet(filters, fileId = undefined, sheetId = undefined, faceUniquenessThreshold = undefined) {
    const { currentFileId, currentSheetId, dispatch, settings, sheetsByFileId, visibilitySettings } = this.props;
    const { defaultFaceUniquenessThreshold } = settings;
    const { visibilityFilter } = visibilitySettings;

    const theFileId = fileId || currentFileId;
    const theSheetId = sheetId || currentSheetId;
    const { thumbsArray } = sheetsByFileId[theFileId][theSheetId];

    const sheetType = getSheetType(sheetsByFileId, theFileId, theSheetId, settings);
    const isFaceType = sheetType === SHEET_TYPE.FACES;

    if (isFaceType) {
      const theFaceUniquenessThreshold = faceUniquenessThreshold || defaultFaceUniquenessThreshold;

      let baseArray = thumbsArray;
      let thumbsFrameNumbers;

      // for an expanded face sheet only get face scan data of these thumbs
      if (filters[FILTER_METHOD.FACEID] !== undefined) {
        thumbsFrameNumbers = thumbsArray.map(thumb => thumb.frameNumber);
      }
      // for all others get all face scan data
      baseArray = await platformRuntime.getFaceScanByFileId(theFileId, thumbsFrameNumbers);

      // faceGroupNumber and occurrence is not necessary for expanded face sheet
      if (filters[FILTER_METHOD.FACEID] === undefined) {
        const baseArrayWithFaceGroupNumber = determineAndInsertFaceGroupNumber(baseArray, theFaceUniquenessThreshold);
        insertFaceOccurrence(baseArrayWithFaceGroupNumber);
        baseArray = baseArrayWithFaceGroupNumber;
        // console.log(baseArray);
      }

      // get sortOrderArray
      const sortOrderArray = filterArray(baseArray, filters);
      // console.log(sortOrderArray);

      // sort thumbs array
      const sortedThumbsArray = sortThumbsArray(thumbsArray, sortOrderArray);

      // update the thumb order
      dispatch(updateOrder(theFileId, theSheetId, sortedThumbsArray));

      // add updated faceArray info to thumbs
      dispatch(changeThumbArray(theFileId, theSheetId, sortOrderArray));

      // change column count for optimisation
      const visibleThumbsCount = getThumbsCountOfArray(sortOrderArray, visibilityFilter);
      this.optimiseGridLayout(currentFileId, currentSheetId, visibleThumbsCount);
    }
  }

  onUpdateSheetFilter = (filter, fileId = undefined, sheetId = undefined, overwrite = true) => {
    const { currentFileId, currentSheetId, currentSheetFilter, dispatch, sheetsByFileId } = this.props;

    const theFileId = fileId || currentFileId;
    const theSheetId = sheetId || currentSheetId;
    let previousFilter = currentSheetFilter;

    let newFilter;
    if (overwrite) {
      // if update is false, the previousFilter will be ignored
      newFilter = filter;
    } else {
      // load specific previousFilter if fileId and sheetId are provided
      if (fileId !== undefined && sheetId !== undefined) {
        previousFilter = getSheetFilter(sheetsByFileId, fileId, sheetId);
      }
      newFilter = {
        ...previousFilter,
        ...filter,
      };
    }

    dispatch(updateSheetFilter(theFileId, theSheetId, newFilter));
  };

  async getFaceData(fileId, sheetId) {
    const { settings, sheetsByFileId, visibilitySettings } = this.props;
    const { defaultFaceUniquenessThreshold } = settings;

    const arrayOfFrameNumbers = getFramenumbersOfSheet(sheetsByFileId, fileId, sheetId, visibilitySettings);
    // console.log(arrayOfFrameNumbers);
    const faceScanArray = await platformRuntime.getFaceScanByFileId(fileId, arrayOfFrameNumbers);

    // calculate occurrences
    const faceScanArrayWithFaceGroupNumber = determineAndInsertFaceGroupNumber(
      faceScanArray,
      defaultFaceUniquenessThreshold,
    );
    insertFaceOccurrence(faceScanArrayWithFaceGroupNumber);

    deleteFaceDescriptorFromFaceScanArray(faceScanArrayWithFaceGroupNumber);
    return faceScanArrayWithFaceGroupNumber;
  }

  addFaceData(fileId, sheetId, payload) {
    const { dispatch } = this.props;
    const { faceScanArray, sortMethod = undefined, optionalSortProperties = undefined } = payload;

    console.log(faceScanArray);
    // add detection information to thumbs
    dispatch(changeAndSortThumbArray(fileId, sheetId, faceScanArray, sortMethod, optionalSortProperties));
    // this.onSortSheet(fileId, sheetId, sortMethod);
  }

  pullObjectUrlFromdatabaseWorkerWindow(deadline) {
    if (platformRuntime.kind !== 'electron') return;
    // it pulls objectUrls from worker_database objectUrlQueue during idle time
    log.debug('now I am not busy - requestIdleCallbackForObjectUrl');
    ipcRenderer.send(
      'message-from-mainWindow-to-databaseWorkerWindow',
      'get-some-objectUrls-from-objectUrlQueue',
      100, // amount
    );
  }

  async runSceneDetection(
    fileId,
    filePath,
    useRatio,
    threshold = this.props.settings.defaultSceneDetectionThreshold,
    sheetId = uuidV4(),
    transformObject = TRANSFORMOBJECT_INIT,
  ) {
    const { dispatch } = this.props;
    const { settings } = this.props;
    const { defaultShotDetectionMethod = SHOT_DETECTION_METHOD.MEAN } = settings;
    const { fileScanRunning } = this.state;
    const timeBeforeGetFrameScanByFileId = Date.now();
    let arrayOfFrameScanData;
    try {
      arrayOfFrameScanData = platformRuntime.kind === 'native'
        ? await platformRuntime.getFrameScanByFileId(fileId)
        : getFrameScanByFileId(fileId);
    } catch (error) {
      log.error('Could not load MoviePrint frame-scan data:', error);
      this.showMessage(error.message || 'Could not load frame-scan data.', 5000, 'error');
      return false;
    }

    const timeAfterGetFrameScanByFileId = Date.now();
    log.debug(`getFrameScanByFileId duration: ${timeAfterGetFrameScanByFileId - timeBeforeGetFrameScanByFileId}`);

    // only start creating a sheet if there is already scanned data or
    // there is no fileScanRunning
    if (arrayOfFrameScanData.length !== 0 || fileScanRunning === false) {
      this.onHideDetectionChart();
      dispatch(setDefaultSheetView(SHEET_VIEW.TIMELINEVIEW));
      dispatch(setCurrentSheetId(sheetId));
      dispatch(updateSheetType(fileId, sheetId, SHEET_TYPE.SCENES));
      dispatch(updateSheetView(fileId, sheetId, SHEET_VIEW.TIMELINEVIEW));
      // get meanArray if it is stored else return false
      // console.log(arrayOfFrameScanData);
      // if meanArray not stored, runFileScan
      if (arrayOfFrameScanData.length === 0) {
        this.setState({ fileScanRunning: true });
        // display toast and set toastId to fileId
        toast(
          ({ closeToast }) => (
            <div>
              Shot detection in progress
              <Button
                compact
                floated="right"
                content="Cancel"
                onClick={() => {
                  this.cancelFileScan(fileId, sheetId);
                  closeToast();
                }}
              />
            </div>
          ),
          {
            toastId: fileId,
            className: `${stylesPop.toast} ${stylesPop.toastInfo}`,
            hideProgressBar: false,
            autoClose: false,
            closeButton: false,
            closeOnClick: false,
          },
        );
        if (platformRuntime.kind === 'native') {
          platformRuntime
            .scanScenes(
              fileId,
              filePath,
              useRatio,
              threshold,
              sheetId,
              transformObject || TRANSFORMOBJECT_INIT,
              defaultShotDetectionMethod,
            )
            .catch(error => {
              this.setState({ fileScanRunning: false });
              toast.dismiss(fileId);
              log.error('Native shot detection failed:', error);
              this.showMessage(error.message || 'Shot detection failed.', 5000, 'error');
            });
        } else {
          ipcRenderer.send(
            'message-from-mainWindow-to-opencvWorkerWindow',
            'send-get-file-scan',
            fileId,
            filePath,
            useRatio,
            threshold,
            sheetId,
            transformObject || TRANSFORMOBJECT_INIT, // need INIT value as undefined is translated to null via IPC
            defaultShotDetectionMethod,
          );
        }
      } else {
        // console.log(meanColorArray);
        let frameScanCount;
        try {
          frameScanCount = platformRuntime.kind === 'native'
            ? await platformRuntime.getFrameScanCount(fileId)
            : getFrameScanCount(fileId);
        } catch (error) {
          log.error('Could not count MoviePrint frame-scan records:', error);
          this.showMessage(error.message || 'Could not read frame-scan status.', 5000, 'error');
          return false;
        }
        this.calculateSceneList(fileId, arrayOfFrameScanData, threshold, sheetId, frameScanCount);
      }
    } else {
      this.showMessage('Sorry, only one shot detection at a time.', 3000, 'error');
    }

    return true;
  }

  pullScenesFromOpencvWorker(deadline) {
    if (platformRuntime.kind === 'native') return;
    // this is used to show a scene detection preview
    // it pulls scenes from worker_opencv sceneQueue during idle time
    log.debug('now I am not busy - requestIdleCallbackForScenes');
    ipcRenderer.send(
      'message-from-mainWindow-to-opencvWorkerWindow',
      'get-some-scenes-from-sceneQueue',
      10, // amount
    );
  }

  calculateSceneList(
    fileId,
    arrayOfFrameScanData,
    threshold = this.props.settings.defaultSceneDetectionThreshold,
    sheetId,
    frameScanDataLengthOverride,
  ) {
    const { dispatch } = this.props;
    const { files, settings } = this.props;

    // check if frameScanData is complete
    const frameCount = getFrameCount(files, fileId);
    const frameScanDataLength = frameScanDataLengthOverride === undefined || frameScanDataLengthOverride === null
      ? getFrameScanCount(fileId)
      : frameScanDataLengthOverride;
    console.log(frameScanDataLength);
    if (frameScanDataLength / frameCount < 0.9) {
      // consider less than 90% as incomplete
      // frameScanData is not complete
      // arrayOfFrameScanData will be repaired in place
      log.error(`frameScanData is not complete: ${frameCount}:${frameScanDataLength}`);
      repairFrameScanData(arrayOfFrameScanData, frameCount);
    }

    const differenceValueArray = arrayOfFrameScanData.map(frame => frame.differenceValue);
    const meanColorArray = arrayOfFrameScanData.map(frame =>
      frame.meanColor ? JSON.parse(frame.meanColor) : [0, 0, 0],
    );

    // calculate threshold with kmeans (the native chart estimate is implemented
    // in JavaScript; the manually selected threshold still controls scene creation).
    let calcThreshold;
    if (platformRuntime.kind === 'native') {
      calcThreshold = calculateNativeSceneThreshold(differenceValueArray);
    } else {
      // convert differenceValueArray into histogram
      const matFromArray = new opencv.Mat([differenceValueArray], opencv.CV_8UC1);
    const vHist = opencv
      .calcHist(matFromArray, [
        {
          channel: 0,
          bins: 256,
          ranges: [0, 256],
        },
      ])
      .convertTo(opencv.CV_32F);

    // convert histogram to array of points
    const histAsArray = vHist.getDataAsArray();
    const points2 = histAsArray.map(([x], index) => new opencv.Point(index, x));

    // run kmeans
    const { labels: kmeansLabels, centers } = opencv.kmeans(
      points2,
      3, // k
      new opencv.TermCriteria(opencv.termCriteria.EPS || opencv.termCriteria.MAX_ITER, 10, 0.1), // termCriteria
      5, // attempts
      opencv.KMEANS_RANDOM_CENTERS, // flags
    );

    // get mainCenter
    const centersYArray = centers.map(center => center.y);
    // get index of max value
    const mainCenterIndex = centersYArray.indexOf(Math.max(...centersYArray));
      // double to get boundary + 1 to compensate for starting with 0
      calcThreshold = Math.round(centers[mainCenterIndex].x) * 2 + 1;
    }
    console.log(calcThreshold);

    const sceneList = calculateSceneListFromDifferenceArray(fileId, differenceValueArray, meanColorArray, threshold);
    console.log(sceneList.map(shot => shot.start));

    const labels = [...Array(differenceValueArray.length).keys()].map(x => String(x));
    const thresholdLine = [
      {
        x: String(0),
        y: String(threshold),
      },
      {
        x: String(differenceValueArray.length - 1),
        y: String(threshold),
      },
    ];
    const calcThresholdLine = [
      {
        x: String(0),
        y: String(calcThreshold),
      },
      {
        x: String(differenceValueArray.length - 1),
        y: String(calcThreshold),
      },
    ];
    const newChartData = {
      labels,
      datasets: [
        {
          label: 'Difference',
          backgroundColor: 'rgb(255, 80, 6)',
          pointRadius: 2,
          data: differenceValueArray,
        },
        {
          label: 'Threshold',
          borderColor: 'rgba(255, 0, 0, 1)',
          borderWidth: 1,
          pointRadius: 0,
          data: thresholdLine,
        },
        {
          label: 'Calculated Threshold',
          borderColor: 'rgba(0, 255, 0, 1)',
          borderWidth: 1,
          pointRadius: 0,
          data: calcThresholdLine,
        },
      ],
    };
    this.setState({
      chartData: newChartData,
    });

    // dispatch(clearScenes(fileId, sheetId));

    // check if scenes detected
    if (sceneList.length !== 0) {
      const tempFile = getFile(files, fileId);
      const clearOldScenes = true;
      dispatch(updateSheetType(tempFile.id, sheetId, SHEET_TYPE.SCENES));
      dispatch(updateSheetView(tempFile.id, sheetId, SHEET_VIEW.TIMELINEVIEW));
      dispatch(updateSheetName(tempFile.id, sheetId, getNewSheetName(getSheetCount(files, tempFile.id))));
      dispatch(updateSheetCounter(tempFile.id));
      dispatch(setCurrentSheetId(sheetId));
      this.optimiseGridLayout(tempFile.id, sheetId, sceneList.length);
      dispatch(setDefaultSheetView(SHEET_VIEW.TIMELINEVIEW));
      console.log(sceneList);
      dispatch(addScenesFromSceneList(tempFile, sceneList, clearOldScenes, settings.defaultCachedFramesSize, sheetId));
    } else {
      this.showMessage('No scenes detected', 3000);
    }
  }

  cancelFileScan(fileId, sheetId = undefined) {
    const { currentSheetId, dispatch, sheetsByFileId } = this.props;
    const { requestIdleCallbackForScenesHandle } = this.state;

    log.error(`Cancel file scan for: ${fileId}`);

    // cancel pullScenesFromOpencvWorker
    window.cancelIdleCallback(requestIdleCallbackForScenesHandle);
    this.setState({
      requestIdleCallbackForScenesHandle: undefined,
    });
    log.debug('now I cancelIdleCallback');

    if (platformRuntime.kind === 'native') {
      nativeFaceScanner.cancel(fileId);
      platformRuntime.cancelSceneScan(fileId).catch(error => {
        log.error('Could not cancel native shot detection:', error);
      });
    } else {
      ipcRenderer.send('message-from-mainWindow-to-opencvWorkerWindow', 'cancelFileScan', fileId);
    }

    this.setState({
      fileScanRunning: false,
    });
    toast.update(fileId, {
      className: `${stylesPop.toast} ${stylesPop.toastError}`,
      // hideProgressBar: false,
      render: 'Detection was cancelled !',
      autoClose: 3000,
      closeButton: true,
      closeOnClick: true,
    });

    // if there was a sheet in progress, delete it again
    if (sheetId !== undefined) {
      dispatch(deleteSheets(fileId, sheetId));
      // if the currentSheet is deleted then switch to the first sheet of the file
      if (currentSheetId === sheetId) {
        const newSheetId = getSheetId(sheetsByFileId, fileId);
        dispatch(setCurrentSheetId(newSheetId));
      }
    }
  }

  onScrubClick(file, scrubThumb, scrubWindowTriggerTime) {
    const { dispatch } = this.props;
    const { allScenes, thumbs } = this.props;

    dispatch(hideMovielist());
    dispatch(hideSettings());

    let scrubScene;
    if (allScenes !== undefined) {
      scrubScene = allScenes.find(scene => scene.sceneId === scrubThumb.thumbId);
    }

    const { thumbLeft: scrubThumbLeft, thumbRight: scrubThumbRight } = getLeftAndRightThumb(thumbs, scrubThumb.thumbId);

    this.setState({
      showScrubWindow: true,
      scrubWindowTriggerTime,
      scrubThumb,
      scrubScene,
      scrubThumbLeft,
      scrubThumbRight,
    });
  }

  onScrubReturn(scrubFrameNumber = undefined) {
    const { dispatch, file, settings, thumbs } = this.props;
    const { keyObject, scrubThumb, sheetType } = this.state;
    console.log(scrubFrameNumber);

    if (scrubFrameNumber !== undefined) {
      if (sheetType === SHEET_TYPE.SCENES) {
        this.onChangeThumb(
          file,
          settings.currentSheetId,
          scrubThumb.thumbId,
          scrubFrameNumber,
          settings.defaultCachedFramesSize,
        );
      } else if (keyObject.altKey || keyObject.shiftKey) {
        const newThumbId = uuidV4();
        if (keyObject.altKey) {
          dispatch(
            addThumb(
              file,
              settings.currentSheetId,
              scrubFrameNumber,
              thumbs.find(thumb => thumb.thumbId === scrubThumb.thumbId).index + 1,
              newThumbId,
              settings.defaultCachedFramesSize,
            ),
          );
        } else {
          // if shiftKey
          dispatch(
            addThumb(
              file,
              settings.currentSheetId,
              scrubFrameNumber,
              thumbs.find(thumb => thumb.thumbId === scrubThumb.thumbId).index,
              newThumbId,
              settings.defaultCachedFramesSize,
            ),
          );
        }
      } else {
        // if normal set new thumb
        this.onChangeThumb(
          file,
          settings.currentSheetId,
          scrubThumb.thumbId,
          scrubFrameNumber,
          settings.defaultCachedFramesSize,
        );
      }
    }
    this.setState({
      showScrubWindow: false,
      scrubWindowTriggerTime: undefined,
    });
  }

  async onExpandClick(file, sceneOrThumbId, parentSheetId, sheetType = undefined) {
    const { dispatch } = this.props;
    const { files, scenes, sheetsArray, sheetsByFileId, settings } = this.props;
    const { defaultFaceUniquenessThreshold } = settings;
    const { sheetsToUpdate } = this.state;
    const { id: fileId } = file;
    // console.log(file);
    // console.log(sceneOrThumbId);
    // console.log(parentSheetId);

    // open movie list so user sees that a new sheet got added
    this.showMovielist();

    // create scenesArray if it does not exist
    let sceneArray = scenes;
    if (sceneArray === undefined || sceneArray.length === 0) {
      sceneArray = createSceneArray(sheetsByFileId, fileId, parentSheetId);
      dispatch(updateSceneArray(fileId, parentSheetId, sceneArray));
    }
    // console.log(sceneArray);

    // get sceneArray
    const sceneIndex = sceneArray.findIndex(item => item.sceneId === sceneOrThumbId);
    const sheetId = sceneOrThumbId;
    // console.log(sheetId);

    // create new sheet if it does not already exist
    if (sheetsArray.findIndex(item => item === sheetId) === -1) {
      // expand face type
      if (sheetType === SHEET_TYPE.FACES) {
        // get frameNumber
        const frameNumber = getFrameNumberWithSceneOrThumbId(sheetsByFileId, fileId, parentSheetId, sceneOrThumbId);
        console.log(frameNumber);

        if (platformRuntime.kind === 'native') {
          try {
            const faceScanArray = await platformRuntime.getFaceScanByFileId(fileId);
            const match = resolveNativeFaceOccurrences(
              faceScanArray,
              frameNumber,
              defaultFaceUniquenessThreshold,
              getOccurrencesOfFace,
            );
            if (!match) {
              this.showMessage('No face data was found for this frame.', 3000, 'error');
              return;
            }
            const { faceIdOfOrigin, foundFrames } = match;
            await platformRuntime.sendEvent(
              'receive-find-face',
              fileId,
              sheetId,
              parentSheetId,
              frameNumber,
              faceIdOfOrigin,
              foundFrames,
            );
          } catch (error) {
            log.error('Could not find occurrences of this face:', error);
            this.showMessage(error.message || 'Could not find this face in the movie.', 5000, 'error');
          }
        } else {
          ipcRenderer.send(
            'message-from-mainWindow-to-databaseWorkerWindow',
            'send-find-face',
            fileId,
            sheetId,
            parentSheetId,
            frameNumber,
            defaultFaceUniquenessThreshold,
          );
        }
      } else {
        const startFrame = sceneArray[sceneIndex].start;
        const endFrame = startFrame + sceneArray[sceneIndex].length - 1;
        let sheetName = `Sequence ${startFrame} - ${endFrame}`;

        if (sheetType === SHEET_TYPE.SCENES) {
          const shotNumber = getShotNumber(sceneOrThumbId, sheetsByFileId, fileId, parentSheetId);
          if (shotNumber !== undefined) {
            sheetName = `Shot #${shotNumber}`;
          }
        }

        dispatch(
          addIntervalSheet(
            file,
            sheetId,
            DEFAULT_THUMB_COUNT, // use constant value instead of defaultThumbCount
            startFrame,
            endFrame,
            settings.defaultCachedFramesSize,
            true, // limitToRange -> do not get more thumbs then between in and out available
          ),
        );
        dispatch(updateSheetName(fileId, sheetId, sheetName)); // set name on file
        dispatch(updateSheetCounter(fileId));
        dispatch(updateSheetType(fileId, sheetId, SHEET_TYPE.INTERVAL));

        // update columnCount
        this.optimiseGridLayout(fileId, sheetId, DEFAULT_THUMB_COUNT);
        dispatch(updateSheetParent(fileId, sheetId, parentSheetId));
      }
    }
    dispatch(updateSheetView(fileId, sheetId, SHEET_VIEW.GRIDVIEW));
    dispatch(setCurrentSheetId(sheetId));
  }

  onAddThumbClick(file, existingThumb, insertWhere) {
    const { dispatch } = this.props;
    // get thumb left and right of existingThumb
    const indexOfAllThumbs = this.props.allThumbs.findIndex(thumb => thumb.thumbId === existingThumb.thumbId);
    const indexOfVisibleThumbs = this.props.thumbs.findIndex(thumb => thumb.thumbId === existingThumb.thumbId);
    const existingThumbFrameNumber = existingThumb.frameNumber;
    const leftThumbFrameNumber = this.props.thumbs[Math.max(0, indexOfVisibleThumbs - 1)].frameNumber;
    const rightThumbFrameNumber = this.props.thumbs[Math.min(this.props.thumbs.length - 1, indexOfVisibleThumbs + 1)]
      .frameNumber;
    const newFrameNumberAfter = limitFrameNumberWithinMovieRange(
      file,
      existingThumbFrameNumber + Math.round((rightThumbFrameNumber - existingThumbFrameNumber) / 2),
    );
    const newFrameNumberBefore = limitFrameNumberWithinMovieRange(
      file,
      leftThumbFrameNumber + Math.round((existingThumbFrameNumber - leftThumbFrameNumber) / 2),
    );

    const newThumbId = uuidV4();
    if (insertWhere === 'after') {
      dispatch(
        addThumb(
          this.props.file,
          this.props.settings.currentSheetId,
          newFrameNumberAfter,
          indexOfAllThumbs + 1,
          newThumbId,
          this.props.settings.defaultCachedFramesSize,
        ),
      )
      .then(thumbId => {
        console.log(thumbId);
        this.onSelectThumbMethod(thumbId); // select new thumb
        return undefined;
      })
      .catch(error => {
        log.error(`There has been a problem with addThumb operation: ${error.message}`);
      });
    } else if (insertWhere === 'before') {
      // if shiftKey
      dispatch(
        addThumb(
          this.props.file,
          this.props.settings.currentSheetId,
          newFrameNumberBefore,
          indexOfAllThumbs,
          newThumbId,
          this.props.settings.defaultCachedFramesSize,
        ),
      )
      .then(thumbId => {
        console.log(thumbId);
        this.onSelectThumbMethod(thumbId); // select new thumb
        return undefined;
      })
      .catch(error => {
        log.error(`There has been a problem with addThumb operation: ${error.message}`);
      });
    }
  }

  onJumpToCutThumbClick(file, thumbId, otherSceneIs) {
    const { currentSheetId } = this.props;
    this.onChangeSheetViewClick(file.id, currentSheetId, SHEET_VIEW.TIMELINEVIEW);
    this.onJumpToCutSceneClick(file, thumbId, otherSceneIs);
  }

  onJumpToCutSceneClick(file, thumbId, otherSceneIs) {
    const { dispatch } = this.props;
    const { allScenes, currentSheetId, sheetsByFileId, visibilitySettings } = this.props;

    dispatch(setView(VIEW.PLAYERVIEW));

    // get all scenes
    let otherScene;
    let cutFrameNumber;
    const selectedThumbsArray = [];
    const clickedScene = allScenes.find(scene => scene.sceneId === thumbId);
    const indexOfVisibleScenes = allScenes.findIndex(scene => scene.sceneId === thumbId);

    // get scene before or after
    if (otherSceneIs === 'after') {
      // only set if before last scene
      if (indexOfVisibleScenes < allScenes.length - 1) {
        otherScene = allScenes[indexOfVisibleScenes + 1];
        cutFrameNumber = otherScene.start;
        selectedThumbsArray.push({
          thumbId: otherScene.sceneId,
        });
      }
    } else if (otherSceneIs === 'before') {
      // only set if after first scene
      if (indexOfVisibleScenes > 0) {
        cutFrameNumber = clickedScene.start;
        selectedThumbsArray.push({
          thumbId: clickedScene.sceneId,
        });
      }
    }
    this.setState({
      selectedThumbsArray,
      jumpToFrameNumber: cutFrameNumber,
    });
  }

  onCutSceneClick(frameToCut) {
    const { dispatch } = this.props;
    const { allScenes, currentSheetId, file, thumbs } = this.props;

    const scene = getSceneFromFrameNumber(allScenes, frameToCut);

    // only cut if there isn't already a cut
    if (frameToCut !== scene.start) {
      dispatch(cutScene(thumbs, allScenes, file, currentSheetId, scene, frameToCut));
    } else {
      const message = 'There is already a cut';
      log.debug(message);
      this.showMessage(message, 3000);
    }
  }

  onMergeSceneClick(frameToCut) {
    const { dispatch } = this.props;
    const { allScenes, currentSheetId, file, thumbs } = this.props;

    const adjacentSceneIndicesArray = getAdjacentSceneIndicesFromCut(allScenes, frameToCut);
    // console.log(adjacentSceneIndicesArray);
    if (adjacentSceneIndicesArray.length === 2) {
      dispatch(mergeScenes(thumbs, allScenes, file, currentSheetId, adjacentSceneIndicesArray));
    }
    const firstSceneId = allScenes[adjacentSceneIndicesArray[0]].sceneId;
    // console.log(firstSceneId);
    this.onSelectThumbMethod(firstSceneId); // select first scene
  }

  onChangeThumb(file, sheetId, thumbId, frameNumber, defaultCachedFramesSize) {
    const { dispatch } = this.props;
    dispatch(changeThumb(sheetId, file, thumbId, frameNumber, defaultCachedFramesSize));
  }

  onAddThumb(file, sheetId, newThumbId, frameNumber, index, defaultCachedFramesSize) {
    const { dispatch } = this.props;
    dispatch(addThumb(file, sheetId, frameNumber, index, newThumbId, defaultCachedFramesSize));
  }

  onViewToggle() {
    const { dispatch } = this.props;
    if (this.props.visibilitySettings.defaultView === VIEW.STANDARDVIEW) {
      this.hideSettings();
      this.hideMovielist();
      dispatch(setView(VIEW.PLAYERVIEW));
    } else {
      dispatch(setView(VIEW.STANDARDVIEW));
    }
  }

  onSaveMoviePrint() {
    const {
      currentFileId,
      currentSheetId,
      currentSecondsPerRow,
      currentSheetView,
      file,
      settings,
      scenes,
      sheetsByFileId,
      visibilitySettings,
    } = this.props;

    // The footer can outlive a sheet transition for a render. Validate the
    // selected file and sheet before reading nested Redux state or starting
    // an export; otherwise a stale selection can terminate the renderer.
    if (!file || !file.id || !settings || !visibilitySettings) {
      this.showMessage('Select a movie before saving a MoviePrint.', 4000, 'error');
      return;
    }
    const fileSheets = sheetsByFileId && sheetsByFileId[file.id];
    const sheet = fileSheets && fileSheets[currentSheetId];
    if (!sheet) {
      this.showMessage('The selected MoviePrint is not ready to be saved yet. Please try again.', 4000, 'error');
      log.error('MoviePrint export aborted: selected sheet is unavailable.', {
        fileId: file.id,
        currentSheetId,
      });
      return;
    }

    try {
      const {
        defaultMoviePrintWidth,
        defaultPaperAspectRatioInv,
        defaultEmbedFilePath,
        defaultEmbedFrameNumbers,
      } = settings;
      const { visibilityFilter } = visibilitySettings;

      const scaleValueObject = getScaleValueObject(
        file,
        settings,
        visibilitySettings,
        getColumnCount(sheetsByFileId, file.id, currentSheetId, settings),
        file.thumbCount,
        defaultMoviePrintWidth,
        currentSheetView === SHEET_VIEW.TIMELINEVIEW ? defaultMoviePrintWidth * defaultPaperAspectRatioInv : undefined,
        1,
        undefined,
        true,
        currentSheetView !== SHEET_VIEW.TIMELINEVIEW ? undefined : scenes,
        currentSecondsPerRow,
      );

      const dataToEmbed = prepareDataToExportOrEmbed(
        file,
        sheet,
        visibilitySettings,
        defaultEmbedFilePath,
        defaultEmbedFrameNumbers,
      );

      const dataToSend = {
        elementId: currentSheetView !== SHEET_VIEW.TIMELINEVIEW ? 'ThumbGrid' : 'SceneGrid',
        file,
        sheetId: currentSheetId,
        moviePrintWidth: defaultMoviePrintWidth,
        settings,
        sheet,
        visibilityFilter,
        scaleValueObject,
        scenes: currentSheetView !== SHEET_VIEW.TIMELINEVIEW ? undefined : scenes,
        currentSecondsPerRow,
        dataToEmbed,
      };

      if (platformRuntime.kind === 'native') {
        this.setState({
          savingMoviePrint: true,
          nativeExportData: dataToSend,
        });
      } else {
        this.setState(
          { savingMoviePrint: true },
          () => ipcRenderer.send(
            'message-from-mainWindow-to-workerWindow',
            'action-save-MoviePrint',
            dataToSend,
          ),
        );
      }
    } catch (error) {
      this.setState({
        savingMoviePrint: false,
        nativeExportData: undefined,
      });
      this.showMessage(
        `MoviePrint could not be prepared for saving: ${error && error.message ? error.message : String(error)}`,
        6000,
        'error',
      );
      log.error('Could not prepare MoviePrint export:', error);
    }
  }

  onSaveAllMoviePrints() {
    log.debug('inside onSaveAllMoviePrints');
    const { files, sheetsByFileId } = this.props;
    const tempFileIds = files.map(file => file.id);
    const tempSheetObjects = [];
    files.map(file => {
      const fileId = file.id;
      const sheetIdArray = getSheetIdArray(sheetsByFileId, fileId);
      if (sheetIdArray !== undefined) {
        sheetIdArray.map(sheetId => {
          tempSheetObjects.push({
            fileId,
            sheetId,
          });
          return undefined;
        });
      } else {
        // if there are no sheets yet, add a new sheetId which
        tempSheetObjects.push({
          fileId,
          sheetId: uuidV4(),
        });
      }
      return undefined;
    });
    log.debug(tempFileIds);
    log.debug(tempSheetObjects);

    const sheetsToPrint = [];
    tempSheetObjects.forEach(sheet => {
      if (
        sheetsByFileId[sheet.fileId] === undefined ||
        sheetsByFileId[sheet.fileId][sheet.sheetId] === undefined ||
        sheetsByFileId[sheet.fileId][sheet.sheetId].thumbsArray === undefined
      ) {
        // if no thumbs were found then initiate to getThumbsForFile
        sheetsToPrint.push({
          fileId: sheet.fileId,
          sheetId: sheet.sheetId,
          status: 'needsThumbs',
        });
      } else {
        // if thumbs were found then go directly to sheetsToPrint
        sheetsToPrint.push({
          fileId: sheet.fileId,
          sheetId: sheet.sheetId,
          status: 'readyForPrinting',
        });
      }
    });
    this.setState({
      sheetsToPrint,
      savingAllMoviePrints: true,
    });
  }

  onAddIntervalSheet(sheetsByFileId, fileId, settings, thumbCount = undefined, columnCount = undefined) {
    const { dispatch } = this.props;
    const { files } = this.props;

    const newSheetId = uuidV4();
    // set columnCount as it is not defined yet
    this.getThumbsForFile(fileId, newSheetId, thumbCount);
    const newColumnCount = columnCount || getColumnCount(sheetsByFileId, fileId, newSheetId, settings);
    dispatch(updateSheetColumnCount(fileId, newSheetId, newColumnCount));
    dispatch(updateSheetName(fileId, newSheetId, getNewSheetName(getSheetCount(files, fileId))));
    dispatch(updateSheetCounter(fileId));
    dispatch(updateSheetType(fileId, newSheetId, SHEET_TYPE.INTERVAL));
    dispatch(updateSheetView(fileId, newSheetId, SHEET_VIEW.GRIDVIEW));
    return newSheetId;
  }

  onAddIntervalSheetClick(fileId = undefined, thumbCount = undefined, columnCount = undefined) {
    // log.debug(`FileListElement clicked: ${file.name}`);
    const { dispatch } = this.props;
    const { currentFileId, sheetsByFileId, settings, visibilitySettings } = this.props;

    // if fileId is undefined then use currentFileId
    const theFileId = fileId || currentFileId;

    dispatch(setCurrentFileId(theFileId));

    const newSheetId = this.onAddIntervalSheet(sheetsByFileId, theFileId, settings, thumbCount, columnCount);

    const sheetView = getSheetView(sheetsByFileId, theFileId, newSheetId, visibilitySettings);
    this.onSetSheetClick(theFileId, newSheetId, sheetView);
  }

  async onAddFaceSheetClick(scanRange = 'scanBetweenInAndOut', scanResolution = undefined) {
    // log.debug(`FileListElement clicked: ${file.name}`);
    const {
      currentFileId,
      currentSheetId,
      dispatch,
      file,
      files,
      sheetsByFileId,
      settings,
      visibilitySettings,
    } = this.props;
    const { defaultFaceConfidenceThreshold, defaultFaceSizeThreshold, defaultFaceUniquenessThreshold } = settings;

    console.log(currentFileId);
    console.log(file);
    const { frameCount, path: filePath, useRatio, transformObject } = file;

    const updateSheet = false;
    const sheetId = uuidV4();

    const faceSortMethod = SORT_METHOD.FACESIZE;

    let frameNumberArray;
    switch (scanRange) {
      case 'scanFramesOfSheet':
        // updateSheet = true;
        // sheetId = currentSheetId;
        frameNumberArray = getVisibleThumbs(
          sheetsByFileId[currentFileId] === undefined
            ? undefined
            : sheetsByFileId[currentFileId][currentSheetId].thumbsArray,
          visibilitySettings.visibilityFilter,
        ).map(thumb => thumb.frameNumber);
        break;
      case 'scanBetweenInAndOut':
        /* eslint no-case-declarations: "off" */
        const lowestFrame = getLowestFrame(
          getVisibleThumbs(
            sheetsByFileId[currentFileId] === undefined
              ? undefined
              : sheetsByFileId[currentFileId][currentSheetId].thumbsArray,
            visibilitySettings.visibilityFilter,
          ),
        );
        const highestFrame = getHighestFrame(
          getVisibleThumbs(
            sheetsByFileId[currentFileId] === undefined
              ? undefined
              : sheetsByFileId[currentFileId][currentSheetId].thumbsArray,
            visibilitySettings.visibilityFilter,
          ),
        );
        const frameCountOfSelection = Math.abs(highestFrame - lowestFrame);
        console.log(`${lowestFrame} | ${highestFrame} | ${frameCountOfSelection}`);
        frameNumberArray = getIntervalArray(
          Math.round(Math.max(1, frameCountOfSelection * scanResolution)), // at least 1
          lowestFrame,
          highestFrame,
          frameCount,
        );
        break;
      case 'scanWholeMovie':
        frameNumberArray = getIntervalArray(Math.round(frameCount * scanResolution), 0, frameCount, frameCount);
        break;
      default:
    }

    if (!updateSheet) {
      // create sheet
      const sheetCount = getSheetCount(files, currentFileId);
      const newSheetName = getNewSheetName(sheetCount);
      dispatch(updateSheetName(currentFileId, sheetId, newSheetName));
      dispatch(updateSheetCounter(currentFileId));
      dispatch(updateSheetType(currentFileId, sheetId, SHEET_TYPE.FACES));
      dispatch(updateSheetView(currentFileId, sheetId, SHEET_VIEW.GRIDVIEW));
      dispatch(setCurrentSheetId(sheetId));
    }

    // filter the frameNumberArray to only include frames which do not have face scan data
    // console.log(frameNumberArray);

    // these frames are already scanned
    const faceScanArray = await platformRuntime.getFaceScanByFileId(currentFileId, frameNumberArray);
    // console.log(faceScanArray);
    const extractedFrameNumbers = faceScanArray.map(item => item.frameNumber);
    // console.log(extractedFrameNumbers);

    // these frames need to be scanned
    const frameArrayToScan = frameNumberArray.filter(item => !extractedFrameNumbers.includes(item));
    // console.log(frameArrayToScan);

    // these frames are already scanned and have faces
    const extractedFrameNumbersWithFaces = faceScanArray
      .filter(item => item.faceCount !== 0)
      .map(item => item.frameNumber);
    // console.log(extractedFrameNumbersWithFaces);

    if (extractedFrameNumbersWithFaces.length !== 0 && !updateSheet) {
      // add thumbs which already have face scan data
      await dispatch(addThumbs(file, sheetId, extractedFrameNumbersWithFaces));
    }

    if (frameArrayToScan.length !== 0) {
      this.setState({ fileScanRunning: true });
      // display toast and set toastId to fileId
      toast(
        ({ closeToast }) => (
          <div>
            Face detection in progress
            <Button
              compact
              floated="right"
              content="Cancel"
              onClick={() => {
                this.cancelFileScan(currentFileId, sheetId);
                closeToast();
              }}
            />
          </div>
        ),
        {
          toastId: currentFileId,
          className: `${stylesPop.toast} ${stylesPop.toastInfo}`,
          hideProgressBar: false,
          autoClose: false,
          closeButton: false,
          closeOnClick: false,
        },
      );

      if (platformRuntime.kind === 'native') {
        nativeFaceScanner.scan({
          file,
          frameNumbers: frameArrayToScan,
          platformRuntime,
          activeFileId: currentFileId,
          sheetId,
          faceSortMethod,
          updateSheet,
          transformObject: transformObject || TRANSFORMOBJECT_INIT,
          frameSize: settings.defaultCachedFramesSize,
          defaultFaceConfidenceThreshold,
          defaultFaceSizeThreshold,
          onProgress: percentage => platformRuntime.sendEvent('progress', currentFileId, percentage),
        }).catch(error => {
          log.error('Native face detection failed:', error);
          this.setState({ fileScanRunning: false });
          if (!error.progressToastSent) {
            this.showMessage('Face detection failed: ' + (error.message || error), 6000, 'error');
          }
        });
      } else {
        ipcRenderer.send(
          'message-from-mainWindow-to-opencvWorkerWindow',
          'send-get-faces',
          currentFileId,
          filePath,
          sheetId,
          frameArrayToScan,
          useRatio,
          settings.defaultCachedFramesSize,
          transformObject || TRANSFORMOBJECT_INIT, // need INIT value as undefined is translated to null via IPC
          defaultFaceConfidenceThreshold,
          defaultFaceSizeThreshold,
          defaultFaceUniquenessThreshold,
          faceSortMethod,
          updateSheet,
        );
      }
    } else {
      // no frames to scan, jump directly to finished getting faces
      await this.onFinishedGettingFaces(currentFileId, sheetId, frameArrayToScan, faceSortMethod, updateSheet);
    }
  }

  onFileListElementClick(fileId) {
    // log.debug(`FileListElement clicked: ${file.name}`);
    const { dispatch } = this.props;
    const { sheetsByFileId, settings, visibilitySettings } = this.props;

    dispatch(setCurrentFileId(fileId));

    let newSheetId = getSheetId(sheetsByFileId, fileId);

    // When clicking on a filelist element for the first time
    if (newSheetId === undefined) {
      newSheetId = this.onAddIntervalSheet(sheetsByFileId, fileId, settings);
    }
    const sheetView = getSheetView(sheetsByFileId, fileId, newSheetId, visibilitySettings);
    // console.log(sheetView);

    this.onSetSheetClick(fileId, newSheetId, sheetView);
  }

  onBackToParentClick() {
    const { currentFileId, currentSheetId, sheetsByFileId, visibilitySettings } = this.props;

    const parentSheetId = getParentSheetId(sheetsByFileId, currentFileId, currentSheetId);
    const isParentSheet = doesSheetExist(sheetsByFileId, currentFileId, parentSheetId);

    if (isParentSheet) {
      const sheetView = getSheetView(sheetsByFileId, currentFileId, parentSheetId, visibilitySettings);
      this.onSetSheetClick(currentFileId, parentSheetId, sheetView);
    } else {
      toast('The parent MoviePrint does not exist anymore', {
        className: `${stylesPop.toast} ${stylesPop.toastError}`,
        autoClose: 3000,
        closeButton: true,
        closeOnClick: true,
      });
    }
  }

  onErrorPosterFrame(file) {
    const { dispatch } = this.props;
    // dispatch(updateThumbObjectUrlFromDB(file.id, undefined, undefined, file.posterFrameId, true));
  }

  getThumbsForFile(fileId, newSheetId = uuidV4(), thumbCount = this.props.settings.defaultThumbCount) {
    log.debug(`inside getThumbsForFileId: ${fileId}`);
    const { dispatch } = this.props;
    const { files, sheetsByFileId, settings } = this.props;
    const file = getFile(files, fileId);

    if (
      sheetsByFileId[fileId] === undefined ||
      sheetsByFileId[fileId][newSheetId] === undefined ||
      sheetsByFileId[fileId][newSheetId].thumbsArray === undefined
    ) {
      log.debug(`addIntervalSheet as no thumbs were found for: ${file.name}`);
      dispatch(
        addIntervalSheet(
          file,
          newSheetId,
          thumbCount,
          file.fadeInPoint,
          file.fadeOutPoint,
          settings.defaultCachedFramesSize,
        ),
      ).catch(error => {
        log.error(error);
      });
    }
  }

  openMoviesDialog() {
    log.debug('inside openMoviesDialog');
    if (platformRuntime.kind === 'native') {
      platformRuntime
        .chooseVideos()
        .then(selectedFiles => {
          if (Array.isArray(selectedFiles) && selectedFiles.length > 0) {
            this.onDrop(selectedFiles);
          }
        })
        .catch(error => {
          log.error('Could not open the native movie picker:', error);
          this.showMessage(error.message || 'Could not open the movie picker.', 5000, 'error');
        });
      return;
    }
    this.dropzoneRef.current.open();
  }

  onOpenFeedbackForm() {
    log.debug('Opening the default mail application for MoviePrint contact.');
    platformRuntime.openExternal('mailto:lighscan.mm@gmail.com').catch(error => {
      log.error('Could not open the default mail application:', error);
      this.showMessage('Could not open your default mail application.', 5000, 'error');
    });
  }

  onCloseFeedbackForm() {
    log.debug('onCloseFeedbackForm');
    this.setState({ showFeedbackForm: false });
  }

  onChangeRow = value => {
    this.setState({ thumbCountTemp: this.state.columnCountTemp * value });
    this.updateScaleValue();
  };

  onChangeColumn = value => {
    const { dispatch } = this.props;
    const tempRowCount = Math.ceil(this.state.thumbCountTemp / this.state.columnCountTemp);
    this.setState({ columnCountTemp: value });
    if (this.state.reCapture) {
      this.setState({ thumbCountTemp: tempRowCount * value });
    }
    if (this.props.file !== undefined) {
      dispatch(updateSheetColumnCount(this.props.file.id, this.props.currentSheetId, value));
      dispatch(setDefaultColumnCount(value));
    }
    this.updateScaleValue();
  };

  onChangeColumnAndApply = value => {
    const { dispatch } = this.props;
    this.setState({
      columnCountTemp: value,
      columnCount: value,
    });
    if (this.props.file !== undefined) {
      dispatch(updateSheetColumnCount(this.props.file.id, this.props.currentSheetId, value));
      dispatch(setDefaultColumnCount(value));
    }
    this.updateScaleValue();
  };

  onToggleFaceRectClick = value => {
    const { dispatch } = this.props;
    if (value === undefined) {
      const { settings } = this.props;
      const { defaultShowFaceRect } = settings;
      dispatch(setDefaultShowFaceRect(!defaultShowFaceRect));
    } else {
      dispatch(setDefaultShowFaceRect(value));
    }
  };

  onChangeShowFaceRectClick = checked => {
    const { dispatch } = this.props;
    dispatch(setDefaultShowFaceRect(checked));
  };

  onShowPaperPreviewClick = checked => {
    const { dispatch } = this.props;
    dispatch(setDefaultShowPaperPreview(checked));
  };

  onOutputPathFromMovieClick = checked => {
    const { dispatch } = this.props;
    dispatch(setDefaultOutputPathFromMovie(checked));
  };

  onPaperAspectRatioClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultPaperAspectRatioInv(value));
  };

  onDetectInOutPointClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultDetectInOutPoint(value));
  };

  onReCaptureClick = checked => {
    // log.debug(`${this.state.columnCount} : ${this.state.columnCountTemp} || ${this.state.thumbCount} : ${this.state.thumbCountTemp}`);
    if (!checked) {
      this.setState({ thumbCountTemp: this.state.thumbCount });
    } else {
      const newThumbCount =
        this.state.columnCountTemp * Math.ceil(this.state.thumbCountTemp / this.state.columnCountTemp);
      this.setState({ thumbCountTemp: newThumbCount });
    }
    this.setState({ reCapture: checked });
  };

  onApplyNewGridClick = () => {
    const { dispatch } = this.props;
    // log.debug(`${this.state.columnCount} : ${this.state.columnCountTemp} || ${this.state.thumbCount} : ${this.state.thumbCountTemp}`);
    this.setState({ columnCount: this.state.columnCountTemp });
    if (this.state.reCapture) {
      this.setState({ thumbCount: this.state.thumbCountTemp });
      this.onThumbCountChange(this.state.columnCountTemp, this.state.thumbCountTemp);
    }
    if (this.props.file !== undefined) {
      dispatch(updateSheetColumnCount(this.props.file.id, this.props.currentSheetId, this.state.columnCountTemp));
    }
    // this.hideSettings();
  };

  onCancelClick = () => {
    // log.debug(this.state.columnCount);
    // log.debug(this.state.thumbCount);
    this.setState({ columnCountTemp: this.state.columnCount });
    this.setState({ thumbCountTemp: this.state.thumbCount });
    this.hideSettings();
  };

  onThumbCountChange = (columnCount, thumbCount) => {
    const { dispatch } = this.props;
    dispatch(setDefaultColumnCount(columnCount));
    dispatch(setDefaultThumbCount(thumbCount));
    if (this.props.currentFileId !== undefined) {
      dispatch(
        addIntervalSheet(
          this.props.file,
          this.props.settings.currentSheetId,
          thumbCount,
          getLowestFrame(
            getVisibleThumbs(
              this.props.sheetsByFileId[this.props.currentFileId] === undefined
                ? undefined
                : this.props.sheetsByFileId[this.props.currentFileId][this.props.settings.currentSheetId].thumbsArray,
              this.props.visibilitySettings.visibilityFilter,
            ),
          ),
          getHighestFrame(
            getVisibleThumbs(
              this.props.sheetsByFileId[this.props.currentFileId] === undefined
                ? undefined
                : this.props.sheetsByFileId[this.props.currentFileId][this.props.settings.currentSheetId].thumbsArray,
              this.props.visibilitySettings.visibilityFilter,
            ),
          ),
          this.props.settings.defaultCachedFramesSize,
        ),
      );
    }
  };

  onChangeMinDisplaySceneLength = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultTimelineViewMinDisplaySceneLengthInFrames(Math.round(value * this.props.file.fps)));
  };

  onChangeMargin = value => {
    const { dispatch, settings } = this.props;
    dispatch(setDefaultMarginRatio(value / settings.defaultMarginSliderFactor));
  };

  onChangeOutputJpgQuality = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultOutputJpgQuality(value));
  };

  onChangeThumbJpgQuality = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultThumbJpgQuality(value));
  };

  onChangeFaceSizeThreshold = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultFaceSizeThreshold(value));
  };

  onChangeFaceConfidenceThreshold = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultFaceConfidenceThreshold(value));
  };

  onChangeFaceUniquenessThreshold = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultFaceUniquenessThreshold(value));
  };

  onChangeDefaultZoomLevel = value => {
    const { dispatch, visibilitySettings } = this.props;
    const { defaultZoomLevel = ZOOM_SCALE } = visibilitySettings;
    let zoomLevel = defaultZoomLevel;
    switch (value) {
      case 'resetZoom':
        zoomLevel = 4;
        break;
      case 'zoomIn':
        zoomLevel += 1;
        break;
      case 'zoomOut':
        zoomLevel -= 1;
        break;
      default:
        if (typeof value === 'number') {
          zoomLevel = value;
        }
    }
    // make sure that it doesn't exceed the arrays limits
    const limitedZoomLevel = limitRange(zoomLevel, 0, SCALE_VALUE_ARRAY.length - 1);
    dispatch(setZoomLevel(limitedZoomLevel));
  };

  onChangeFrameinfoScale = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultFrameinfoScale(value));
  };

  onChangeFrameinfoMargin = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultFrameinfoMargin(value));
  };

  onChangeSceneDetectionThreshold = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultSceneDetectionThreshold(value));
  };

  onChangeTimelineViewSecondsPerRow = value => {
    const { dispatch } = this.props;
    const { file, currentSheetId } = this.props;

    if (file !== undefined) {
      dispatch(updateSheetSecondsPerRow(file.id, currentSheetId, value));
    }
    dispatch(setDefaultTimelineViewSecondsPerRow(value));
  };

  onChangeTimelineViewWidthScale = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultTimelineViewWidthScale(value));
  };

  onTimelineViewFlowClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultTimelineViewFlow(value));
  };

  onToggleHeaderClick = value => {
    const { dispatch } = this.props;
    if (value === undefined) {
      const { settings } = this.props;
      const { defaultShowHeader } = settings;
      dispatch(setDefaultShowHeader(!defaultShowHeader));
    } else {
      dispatch(setDefaultShowHeader(value));
    }
  };

  onToggleImagesClick = value => {
    const { dispatch } = this.props;
    if (value === undefined) {
      const { settings } = this.props;
      const { defaultShowImages } = settings;
      dispatch(setDefaultShowImages(!defaultShowImages));
    } else {
      dispatch(setDefaultShowImages(value));
    }
  };

  onShowPathInHeaderClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultShowPathInHeader(value));
  };

  onShowDetailsInHeaderClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultShowDetailsInHeader(value));
  };

  onShowTimelineInHeaderClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultShowTimelineInHeader(value));
  };

  onRoundedCornersClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultRoundedCorners(value));
  };

  onMoviePrintBackgroundColorClick = (colorLocation, color) => {
    const { dispatch } = this.props;
    switch (colorLocation) {
      case 'moviePrintBackgroundColor':
        dispatch(setDefaultMoviePrintBackgroundColor(color));
        break;
      case 'frameninfoBackgroundColor':
        dispatch(setDefaultFrameinfoBackgroundColor(color));
        break;
      case 'frameinfoColor':
        dispatch(setDefaultFrameinfoColor(color));
        break;
      default:
        dispatch(setDefaultMoviePrintBackgroundColor(color));
    }
  };

  onToggleShowHiddenThumbsClick = () => {
    const { dispatch } = this.props;
    if (this.props.visibilitySettings.visibilityFilter === THUMB_SELECTION.ALL_THUMBS) {
      dispatch(setVisibilityFilter(THUMB_SELECTION.VISIBLE_THUMBS));
    } else {
      dispatch(setVisibilityFilter(THUMB_SELECTION.ALL_THUMBS));
    }
  };

  onShowHiddenThumbsClick = value => {
    const { dispatch } = this.props;
    if (value) {
      dispatch(setVisibilityFilter(THUMB_SELECTION.ALL_THUMBS));
    } else {
      dispatch(setVisibilityFilter(THUMB_SELECTION.VISIBLE_THUMBS));
    }
  };

  onThumbInfoClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultThumbInfo(value));
  };

  onRemoveMovieListItem = fileId => {
    const { dispatch } = this.props;
    const { files } = this.props;
    if (files.length === 1) {
      dispatch(hideMovielist());
    }
    dispatch(removeMovieListItem(fileId));
    // dispatch(setCurrentSheetId(newSheetId));
  };

  onEditTransformListItemClick = fileId => {
    this.setState({
      showTransformModal: true,
      fileIdToTransform: fileId,
    });
  };

  onChangeTransform = (fileId, transformObjectState) => {
    const { currentFileId, dispatch, files } = this.props;
    const { fileIdToTransform } = this.state;
    const { aspectRatioInv, cropTop, cropBottom, cropLeft, cropRight, rotationFlag } = transformObjectState;
    console.log(transformObjectState);

    const transformObjectBefore = getFileTransformObject(files, fileId);
    console.log(transformObjectBefore);

    const wasThereAChange =
      transformObjectBefore.rotationFlag !== rotationFlag ||
      transformObjectBefore.cropTop !== cropTop ||
      transformObjectBefore.cropBottom !== cropBottom ||
      transformObjectBefore.cropLeft !== cropLeft ||
      transformObjectBefore.cropRight !== cropRight;
    const wasThereAChangeInAspectRatio = transformObjectBefore.aspectRatioInv !== aspectRatioInv;

    console.log(wasThereAChange);
    console.log(wasThereAChangeInAspectRatio);

    if (wasThereAChange) {
      // always update rotation before cropping as this is the same order it is applied when capturing a thumb
      if (rotationFlag === RotateFlags.ROTATE_90_CLOCKWISE || rotationFlag === RotateFlags.ROTATE_90_COUNTERCLOCKWISE) {
        dispatch(rotateWidthAndHeight(fileId, true));
      } else {
        dispatch(rotateWidthAndHeight(fileId, false));
      }
      dispatch(updateCropping(fileId, rotationFlag, cropTop, cropBottom, cropLeft, cropRight, aspectRatioInv));
      if (wasThereAChangeInAspectRatio && currentFileId === fileId) {
        // only update if currentFileId, else it will be updated next time when the user switches to this fileId
        this.updateScaleValue(aspectRatioInv);
      }
    } else if (wasThereAChangeInAspectRatio) {
      dispatch(updateAspectRatio(fileId, aspectRatioInv));
      if (currentFileId === fileId) {
        // only update if currentFileId, else it will be updated next time when the user switches to this fileId
        this.updateScaleValue(aspectRatioInv);
      }
    }

    this.setState({
      showTransformModal: false,
      fileIdToTransform: undefined,
      ...(wasThereAChange && { fileIdToBeRecaptured: fileIdToTransform }),
    });
  };

  onScanMovieListItemClick = fileId => {
    const { currentFileId, files } = this.props;

    // if fileId is undefined then use currentFileId
    const theFileId = fileId || currentFileId;
    const file = getFile(files, theFileId);

    this.runSceneDetection(theFileId, file.path, file.useRatio, undefined, undefined, file.transformObject);
  };

  onReplaceMovieListItemClick = async fileId => {
    const { dispatch, files, settings, sheetsByFileId } = this.props;
    const file = getFile(files, fileId);
    if (!file) return;

    if (platformRuntime.kind === 'native') {
      try {
        const replacement = await platformRuntime.chooseMovieReplacement(file.path);
        if (!replacement || !replacement.path) return;

        const replacementInfo = await platformRuntime.getFileInfo(replacement.path);
        if (!replacementInfo) {
          throw new Error('The selected video file could not be accessed.');
        }

        const onlyReplace = file.lastModified !== undefined;
        const loaded = await this.loadNativeMovie(
          fileId,
          replacement.path,
          file.posterFrameId,
          onlyReplace,
          false,
          true,
        );
        if (!loaded) {
          // openSession may have replaced the old decoder before the new file failed.
          await platformRuntime.openMediaSession(file.id, file.path).catch(restoreError => {
            log.error('Could not restore the original MoviePrint media session:', restoreError);
          });
          return;
        }

        dispatch(replaceFileDetails(
          fileId,
          replacement.path,
          replacement.name || path.basename(replacement.path),
          replacementInfo.size !== undefined ? replacementInfo.size : replacement.size,
          replacementInfo.lastModified !== undefined ? replacementInfo.lastModified : replacement.lastModified,
        ));
        dispatch(updateFileMissingStatus(fileId, false));

        if (onlyReplace) {
          this.setState({ fileIdToBeRecaptured: fileId });
        } else {
          this.setState({ fileIdToBeCaptured: fileId });
        }
      } catch (error) {
        log.error('Could not replace the MoviePrint source movie:', error);
        this.showMessage(
          'Could not replace movie: ' + (error.message || error),
          5000,
          'error',
        );
      }
      return;
    }
    const { path: originalFilePath, lastModified: lastModifiedOfPrevious } = file;
    const newPathArray = dialog.showOpenDialogSync({
      title: 'Replace movie',
      defaultPath: originalFilePath,
      buttonLabel: 'Replace with',
      filters: [{ name: 'All Files', extensions: ['*'] }],
      properties: ['openFile'],
    });
    const newFilePath = newPathArray !== undefined ? newPathArray[0] : undefined;
    if (newFilePath) {
      log.debug(newFilePath);
      const fileName = path.basename(newFilePath);
      const { lastModified, size } = getFileStatsObject(newFilePath);
      dispatch(replaceFileDetails(fileId, newFilePath, fileName, size, lastModified));

      // change video for videoPlayer to the new one
      try {
        this.setState({
          opencvVideo: platformRuntime.kind === 'electron' ? new opencv.VideoCapture(newFilePath) : undefined,
        });
      } catch (e) {
        log.error(e);
      }

      // // change fileScanStatus
      // dispatch(updateFileScanStatus(fileId, false));
      // // remove entries from frameScanList sqlite3
      // deleteFileIdFromFrameScanList(fileId);

      dispatch(updateFileMissingStatus(fileId, false));

      // use lastModified as indicator if the movie which will be replaced existed
      // if lastModified is undefined, then do not onlyReplace
      let onlyReplace = true;
      if (lastModifiedOfPrevious === undefined) {
        log.debug('lastModifiedOfPrevious is undefined');
        onlyReplace = false;
      }

      ipcRenderer.send(
        'message-from-mainWindow-to-opencvWorkerWindow',
        'send-get-file-details',
        fileId,
        newFilePath,
        file.posterFrameId,
        onlyReplace,
      );
      if (onlyReplace) {
        this.setState({
          fileIdToBeRecaptured: fileId,
        });
      } else {
        this.setState({
          fileIdToBeCaptured: fileId,
        });
      }
    }
  };

  onDuplicateSheetClick = (fileId, sheetId) => {
    const { dispatch } = this.props;
    const { currentFileId, currentSheetId, files, settings, sheetsByFileId } = this.props;

    // if fileId  and or sheetId are undefined then use currentFileId and or currentSheetId
    const theFileId = fileId || currentFileId;
    const theSheetId = sheetId || currentSheetId;

    const newSheetId = uuidV4();
    dispatch(duplicateSheet(theFileId, theSheetId, newSheetId));
    dispatch(updateSheetName(theFileId, newSheetId, getNewSheetName(getSheetCount(files, theFileId)))); // set name on firstFile
    dispatch(updateSheetCounter(theFileId));
    dispatch(setCurrentSheetId(newSheetId));

    // if interval scene then create artificial sceneArray
    if (getSheetType(sheetsByFileId, theFileId, theSheetId, settings) === SHEET_TYPE.INTERVAL) {
      const sceneArray = createSceneArray(sheetsByFileId, theFileId, newSheetId);
      dispatch(updateSceneArray(theFileId, newSheetId, sceneArray));
    }
  };

  onConvertToIntervalBasedClick = (fileId, sheetId) => {
    const { dispatch } = this.props;

    dispatch(updateSheetType(fileId, sheetId, SHEET_TYPE.INTERVAL));
  };

  onExportSheetClick = (fileId, sheetId, exportType, fps) => {
    const { files, settings, sheetsByFileId, visibilitySettings } = this.props;
    log.debug(`onExportSheetClick: ${exportType}`);
    const sheet = getSheet(sheetsByFileId, fileId, sheetId);
    const sheetName = getSheetName(sheetsByFileId, fileId, sheetId);
    const fileName = getFileName(files, fileId);
    const filePath = getFilePath(files, fileId);
    // not sure if that is needed so I deactivated it for now
    // const isDropFrame = (roundNumber(fps) === 29.97) || (roundNumber(fps) === 59.94);
    const isDropFrame = false;
    let exportObject;
    if (exportType === EXPORT_FORMAT_OPTIONS.JSON) {
      const file = getFile(files, fileId);
      const dataToExport = prepareDataToExportOrEmbed(file, sheet, visibilitySettings);
      exportObject = JSON.stringify(dataToExport, null, '\t'); // for pretty print with tab
    } else if (exportType === EXPORT_FORMAT_OPTIONS.EDL) {
      const sceneArray = getEDLscenes(sheetsByFileId, fileId, sheetId, visibilitySettings, fps);
      exportObject = sceneArray.join(`
* FROM CLIP NAME: ${fileName}

`);
      exportObject = `TITLE: ${fileName}
FCM: ${isDropFrame ? 'DROP FRAME' : 'NON-DROP FRAME'}

${exportObject}`;
    }
    const filePathDirectory = path.dirname(filePath);
    const outputPath = settings.defaultOutputPathFromMovie ? filePathDirectory : settings.defaultOutputPath;
    const filePathAndName = path.join(outputPath, `${fileName}-${sheetName}.${exportType}`);
    log.debug(exportObject);
    platformRuntime
      .saveTextFile(sheetId, filePathAndName, exportObject)
      .then(result => {
        if (result && result.saved && !result.completionHandledByLegacyIPC) {
          this.showMessage(
            `MoviePrint JSON exported successfully: ${result.path}`,
            3000,
            'info',
          );
        }
      })
      .catch(error => {
        this.showMessage(error.message, 5000, 'error');
        log.error(error);
      });
  };

  onImportMoviePrint = (filePath = undefined) => {
    log.debug('onImportMoviePrint');

    // The Swift host selects and reads the project file itself. It extracts PNG
    // tEXt chunks natively, so binary image data never has to cross the JS bridge.
    if (filePath === undefined && platformRuntime.kind === 'native') {
      platformRuntime
        .readMoviePrint()
        .then(importFile => {
          if (importFile) {
            return this.importMoviePrintData(importFile.path, importFile);
          }
          return undefined;
        })
        .catch(error => {
          log.error(error);
          this.showMessage(error.message || 'Could not import MoviePrint file.', 5000, 'error');
        });
      return;
    }

    let newPath = filePath;

    // Keep the original Electron dialog and file-reading path unchanged.
    if (filePath === undefined) {
      const newPathArray = dialog.showOpenDialogSync({
        filters: [{ name: 'PNG or JSON', extensions: ['png', 'json'] }],
        properties: ['openFile'],
      });
      newPath = newPathArray !== undefined ? newPathArray[0] : undefined;
    }

    if (newPath) {
      log.debug(newPath);
      fs.readFile(newPath, (err, data) => {
        if (err) {
          return log.error(err);
        }
        this.importMoviePrintData(newPath, data).catch(error => {
          log.error(error);
          this.showMessage(error.message || 'Could not import MoviePrint file.', 5000, 'error');
        });
      });
    }
  };

  importMoviePrintData = async (newPath, data) => {
    const { dispatch, files, settings } = this.props;
    const fileExtension = data && data.fileExtension
      ? data.fileExtension.toLowerCase()
      : path.extname(newPath).toLowerCase();

    let newFilePath;
    let transformObject;
    let columnCount;
    let frameNumberArray;
    let sceneArray;
    let dataAvailable = false;

    if (fileExtension === '.png' || fileExtension === 'png') {
      const textChunks = Array.isArray(data && data.textChunks)
        ? data.textChunks
        : extract(data).filter(chunk => chunk.name === 'tEXt').map(chunk => text.decode(chunk.data));
      log.debug(`The png file ${newPath} has the following data embedded:`);
      log.debug(textChunks);

      if (textChunks.length !== 0) {
        const getTextChunk = keyword => textChunks.find(chunk => chunk.keyword === keyword);
        const filePathChunk = getTextChunk('filePath');
        const transformObjectChunk = getTextChunk('transformObject');
        const columnCountChunk = getTextChunk('columnCount');
        const frameNumberArrayChunk = getTextChunk('frameNumberArray');
        const sceneArrayChunk = getTextChunk('sceneArray');

        if (filePathChunk && columnCountChunk && frameNumberArrayChunk && sceneArrayChunk) {
          newFilePath = decodeURIComponent(filePathChunk.text);
          const transformObjectString = transformObjectChunk ? transformObjectChunk.text : 'undefined';
          transformObject = transformObjectString !== 'undefined' ? JSON.parse(transformObjectString) : undefined;
          columnCount = Number(columnCountChunk.text);
          const frameNumberArrayString = frameNumberArrayChunk.text;
          frameNumberArray = frameNumberArrayString !== 'undefined' ? JSON.parse(frameNumberArrayString) : undefined;
          const sceneArrayString = sceneArrayChunk.text;
          sceneArray = sceneArrayString !== 'undefined' ? JSON.parse(sceneArrayString) : undefined;
          if (
            newFilePath &&
            ((frameNumberArray !== undefined && frameNumberArray.length > 0) ||
              (sceneArray !== undefined && sceneArray.length > 0))
          ) {
            dataAvailable = true;
          }
        }
      }
    } else {
      const jsonText = data && typeof data.jsonText === 'string' ? data.jsonText : data;
      const jsonData = JSON.parse(jsonText);
      log.debug(`The json file ${newPath} has the following data:`);
      log.debug(jsonData);

      newFilePath = jsonData.filePath;
      transformObject = jsonData.transformObject;
      columnCount = Number(jsonData.columnCount);
      frameNumberArray = jsonData.frameNumberArray;
      sceneArray = jsonData.sceneArray;
      if (
        newFilePath !== undefined &&
        columnCount !== undefined &&
        ((frameNumberArray !== undefined && frameNumberArray.length > 0) ||
          (sceneArray !== undefined && sceneArray.length > 0))
      ) {
        dataAvailable = true;
      }
    }

    if (dataAvailable) {
      this.showMessage('Data was found! Loading...', 3000, 'success');
      const fileName = path.basename(newFilePath);
      const fileStats = platformRuntime.kind === 'native'
        ? await platformRuntime.getFileInfo(newFilePath)
        : getFileStatsObject(newFilePath);
      const { lastModified, size } = fileStats || {};

      const fileId = uuidV4();
      const posterFrameId = uuidV4();
      const sheetId = uuidV4();

      let transformObjectToAdd;
      if (transformObject !== undefined) {
        transformObjectToAdd = {
          // rotationFlag: transformObject.rotationFlag || RotateFlags.NO_ROTATION,
          rotationFlag: RotateFlags.NO_ROTATION, // ignoring rotationFlag for now as the capturing in the correct orientation is not yet solved
          cropTop: transformObject.cropTop || 0,
          cropBottom: transformObject.cropBottom || 0,
          cropLeft: transformObject.cropLeft || 0,
          cropRight: transformObject.cropRight || 0,
          aspectRatioInv: transformObject.aspectRatioInv || null,
        };
      }

      const fileToAdd = {
        id: fileId,
        lastModified,
        name: fileName,
        path: newFilePath,
        size,
        fileMissingStatus: lastModified === undefined, // if lastModified is undefined than the file is missing
        posterFrameId,
        transformObject: transformObjectToAdd,
      };
      dispatch({
        type: 'ADD_MOVIE_LIST_ITEMS',
        payload: [fileToAdd],
      });

      // make interval sheet if frameNumberArray else shot based sheet
      if (frameNumberArray !== undefined) {
        dispatch(addNewThumbsWithOrder(fileToAdd, sheetId, frameNumberArray, settings.defaultCachedFramesSize));
        dispatch(updateSheetType(fileId, sheetId, SHEET_TYPE.INTERVAL));
        dispatch(updateSheetView(fileId, sheetId, SHEET_VIEW.GRIDVIEW));
      } else {
        const clearOldScenes = true;
        dispatch(
          addScenesFromSceneList(fileToAdd, sceneArray, clearOldScenes, settings.defaultCachedFramesSize, sheetId),
        );
        dispatch(updateSheetType(fileId, sheetId, SHEET_TYPE.SCENES));
        dispatch(updateSheetView(fileId, sheetId, SHEET_VIEW.TIMELINEVIEW));
      }

      dispatch(updateSheetName(fileId, sheetId, getNewSheetName(getSheetCount(files, fileId)))); // set name on file
      dispatch(updateSheetCounter(fileId));
      dispatch(setCurrentSheetId(sheetId));
      dispatch(updateSheetColumnCount(fileId, sheetId, columnCount));
      dispatch(setCurrentFileId(fileId));

      if (platformRuntime.kind === 'native') {
        this.loadNativeMovie(fileId, newFilePath, posterFrameId, false, true);
      } else {
        ipcRenderer.send(
          'message-from-mainWindow-to-opencvWorkerWindow',
          'send-get-file-details',
          fileId,
          newFilePath,
          posterFrameId,
          false,
          true,
        );
      }
    } else {
      this.showMessage('No fitting data found or embedded', 3000, 'error');
    }
  };

  onOpenFileExplorer = (value = undefined) => {
    const { file, settings } = this.props;
    const { defaultOutputPath, defaultOutputPathFromMovie } = settings;
    // open default output path if undefined
    let path;
    let isFolder = false;
    if (value === undefined) {
      path = defaultOutputPathFromMovie ? file.path : defaultOutputPath;
      isFolder = !defaultOutputPathFromMovie;
    } else {
      path = value;
    }
    platformRuntime.openInFinder(path, isFolder).catch(error => log.error(error));
  };

  onClearMovieList = () => {
    const { dispatch } = this.props;
    dispatch(setView(VIEW.STANDARDVIEW));
    dispatch(clearMovieList());
    dispatch(hideMovielist());
    dispatch(hideSettings());
  };

  onDeleteSheetClick = (fileId, sheetId) => {
    const { dispatch } = this.props;
    const { currentSheetId, sheetsByFileId } = this.props;
    dispatch(deleteSheets(fileId, sheetId));
    // if the currentSheet is deleted then switch to the first sheet of the file
    if (currentSheetId === sheetId) {
      const newSheetId = getSheetId(sheetsByFileId, fileId);
      dispatch(setCurrentSheetId(newSheetId));
    }
  };

  onSetSheetClick = (fileId, sheetId, sheetView) => {
    const { dispatch } = this.props;
    const { currentFileId } = this.props;
    if (fileId !== currentFileId) {
      dispatch(setCurrentFileId(fileId));
    }
    dispatch(setCurrentSheetId(sheetId));
    if (sheetView === SHEET_VIEW.TIMELINEVIEW) {
      this.onReCaptureClick(false);
    }
    dispatch(setDefaultSheetView(sheetView));
  };

  onSubmitMoviePrintNameClick = (fileId, sheetId, newName) => {
    const { dispatch } = this.props;

    dispatch(updateSheetName(fileId, sheetId, newName));
  };

  onChangeSheetViewClick = (fileId, sheetId, sheetView) => {
    const { dispatch } = this.props;
    const { currentFileId, currentSheetId, sheetsByFileId, settings } = this.props;

    // if fileId  and or sheetId are undefined then use currentFileId and or currentSheetId
    const theFileId = fileId || currentFileId;
    const theSheetId = sheetId || currentSheetId;

    // if sheet type interval then create 'artificial' scene Array
    const sheetType = getSheetType(sheetsByFileId, theFileId, theSheetId, settings);
    if (sheetType === SHEET_TYPE.INTERVAL) {
      const sceneArray = createSceneArray(sheetsByFileId, theFileId, theSheetId);
      dispatch(updateSceneArray(theFileId, theSheetId, sceneArray));
    }
    dispatch(updateSheetView(theFileId, theSheetId, sheetView));

    if (sheetView === SHEET_VIEW.TIMELINEVIEW) {
      this.onReCaptureClick(false);
    }
  };

  toggleSheetView = (fileId, sheetId) => {
    const { sheetsByFileId, visibilitySettings } = this.props;
    const sheetView = getSheetView(sheetsByFileId, fileId, sheetId, visibilitySettings);
    let newSheetView;
    if (sheetView === SHEET_VIEW.GRIDVIEW) {
      newSheetView = SHEET_VIEW.TIMELINEVIEW;
    } else {
      newSheetView = SHEET_VIEW.GRIDVIEW;
    }
    this.onChangeSheetViewClick(fileId, sheetId, newSheetView);
  };

  setOrToggleDefaultSheetView = (sheetView = undefined) => {
    const { dispatch } = this.props;
    const { visibilitySettings } = this.props;
    let newSheetView = sheetView;
    if (newSheetView === undefined) {
      if (visibilitySettings.defaultSheetView === SHEET_VIEW.GRIDVIEW) {
        newSheetView = SHEET_VIEW.TIMELINEVIEW;
      } else if (visibilitySettings.defaultSheetView === SHEET_VIEW.TIMELINEVIEW) {
        newSheetView = SHEET_VIEW.GRIDVIEW;
      }
    }
    dispatch(setDefaultSheetView(newSheetView));
  };

  onSetViewClick = value => {
    const { dispatch } = this.props;
    const { currentFileId, currentSheetId, currentSheetType, scenes, sheetsByFileId, settings } = this.props;

    if (value === VIEW.PLAYERVIEW) {
      this.hideSettings();
      this.hideMovielist();
    }

    // change defaultSheetView to gridview for interval type as it should not have
    // a cut mode (timelineview) in playerview
    if (currentSheetType === SHEET_TYPE.INTERVAL) {
      dispatch(setDefaultSheetView(SHEET_VIEW.GRIDVIEW));
    }
    // remove selection when switching back to standard view
    if (value === VIEW.STANDARDVIEW) {
      this.onDeselectThumbMethod();
    }
    dispatch(setView(value));
  };

  onChangeDefaultMoviePrintName = value => {
    const { dispatch } = this.props;
    // log.debug(value);
    dispatch(setDefaultMoviePrintName(value));
  };

  onChangeDefaultSingleThumbName = value => {
    const { dispatch } = this.props;
    // log.debug(value);
    dispatch(setDefaultSingleThumbName(value));
  };

  onChangeDefaultAllThumbsName = value => {
    const { dispatch } = this.props;
    // log.debug(value);
    dispatch(setDefaultAllThumbsName(value));
  };

  onChangeOutputPathClick = () => {
    const { dispatch } = this.props;
    platformRuntime
      .chooseExportDirectory()
      .then(result => {
        if (result && result.path) {
          dispatch(setDefaultOutputPath(result.path));
        }
      })
      .catch(error => log.error(error));
  };

  onOutputFormatClick = value => {
    const { dispatch } = this.props;
    // log.debug(value);
    dispatch(setDefaultOutputFormat(value));
  };

  onThumbFormatClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultThumbFormat(value));
  };

  onFrameinfoPositionClick = value => {
    const { dispatch } = this.props;
    // log.debug(value);
    dispatch(setDefaultFrameinfoPosition(value));
  };

  onCachedFramesSizeClick = value => {
    const { dispatch } = this.props;
    // log.debug(value);
    dispatch(setDefaultCachedFramesSize(value));
  };

  onOverwriteClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultSaveOptionOverwrite(value));
  };

  onIncludeIndividualClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultSaveOptionIncludeIndividual(value));
  };

  onEmbedFrameNumbersClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultEmbedFrameNumbers(value));
  };

  onEmbedFilePathClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultEmbedFilePath(value));
  };

  onOpenFileExplorerAfterSavingClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultOpenFileExplorerAfterSaving(value));
  };

  onThumbnailScaleClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultThumbnailScale(value));
  };

  onMoviePrintWidthClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultMoviePrintWidth(value));
  };

  onShotDetectionMethodClick = value => {
    const { dispatch } = this.props;
    dispatch(setDefaultShotDetectionMethod(value));
  };

  render() {
    const {
      dropzoneActive,
      feedbackFormIsLoading,
      objectUrlObjects,
      scaleValueObject,
      opencvVideo,
      showScrubWindow,
    } = this.state;
    const { dispatch } = this.props;
    const {
      allScenes,
      allThumbs,
      currentFileId,
      currentHasParent,
      currentSecondsPerRow,
      currentSheetFilter,
      currentSheetName,
      currentSheetType,
      currentSheetView,
      currentSheetId,
      file,
      files,
      scenes,
      sheetsByFileId,
      settings,
      visibilitySettings,
    } = this.props;

    const {
      [FILTER_METHOD.AGE]: ageFilter = {
        enabled: false,
      },
      [FILTER_METHOD.DISTTOORIGIN]: uniqueFilter = {
        enabled: false,
      },
      [FILTER_METHOD.FACECOUNT]: faceCountFilter = {
        enabled: false,
      },
      [FILTER_METHOD.FACEOCCURRENCE]: faceOccurrenceFilter = {
        enabled: false,
      },
      [FILTER_METHOD.FACESIZE]: sizeFilter = {
        enabled: false,
      },
      [FILTER_METHOD.GENDER]: genderFilter = {
        enabled: false,
      },
      [FILTER_METHOD.FACEID]: faceIdFilter = {
        enabled: false,
      },
    } = currentSheetFilter;

    const { defaultSheetView } = visibilitySettings;

    const fileCount = files.length;

    let isGridView = true;
    if (currentSheetView === SHEET_VIEW.TIMELINEVIEW) {
      isGridView = false;
    }

    // get objectUrls by reading all currently visible thumbs and get the corresponding objectUrls from the objectUrlObjects
    let filteredObjectUrlObjects;
    if (allThumbs !== undefined && objectUrlObjects.length !== 0) {
      // create array of all currently visible frameIds
      const arrayOfFrameIds = allThumbs.map(thumb => thumb.frameId);

      // filter objectUrlObjects with arrayOfFrameIds
      filteredObjectUrlObjects = Object.keys(objectUrlObjects)
        .filter(key => arrayOfFrameIds.includes(key))
        .reduce((obj, key) => {
          return {
            ...obj,
            [key]: objectUrlObjects[key],
          };
        }, {});

      // console.log(filteredObjectUrlObjects);
    }

    let filteredPosterFrameObjectUrlObjects;
    if (files !== undefined && objectUrlObjects.length !== 0) {
      // get objectUrls by reading all files and get the corresponding objectUrls from the objectUrlObjects
      // create array of all currently visible frameIds
      const arrayOfPosterFrameIds = files.map(file => file.posterFrameId);

      // filter objectUrlObjects with arrayOfPosterFrameIds
      filteredPosterFrameObjectUrlObjects = Object.keys(objectUrlObjects)
        .filter(key => arrayOfPosterFrameIds.includes(key))
        .reduce((obj, key) => {
          return {
            ...obj,
            [key]: objectUrlObjects[key],
          };
        }, {});

      // console.log(filteredPosterFrameObjectUrlObjects);
    }

    // const chartHeight = this.state.containerHeight / 4;
    const chartHeight = 250;

    // only for savingAllMoviePrints
    // get name of file currently printing
    let fileToPrint;
    if (this.state.savingAllMoviePrints) {
      fileToPrint = getObjectProperty(
        () =>
          this.props.files.find(
            file =>
              file.id ===
              getObjectProperty(() => this.state.sheetsToPrint.find(item => item.status === 'printing').fileId),
          ).name,
      );
    }

    // for EditTransformModal
    let fileToTransform;
    if (this.state.fileIdToTransform !== undefined) {
      fileToTransform = files.find(file => file.id === this.state.fileIdToTransform);
    }

    return (
      <Dropzone
        ref={this.dropzoneRef}
        noClick
        noKeyboard
        style={{ position: 'relative' }}
        accept={this.state.accept}
        onDrop={this.onDrop.bind(this)}
        onDragEnter={this.onDragEnter.bind(this)}
        onDragLeave={this.onDragLeave.bind(this)}
        className={styles.dropzoneshow}
        acceptClassName={styles.dropzoneshowAccept}
        rejectClassName={styles.dropzoneshowReject}
      >
        {({ getRootProps, getInputProps, isDragAccept, isDragReject }) => {
          return (
            <div {...getRootProps()}>
              <input {...getInputProps()} />
              <div className={`${styles.Site}`}>
                <HeaderComponent
                  visibilitySettings={visibilitySettings}
                  settings={settings}
                  file={file}
                  fileCount={fileCount}
                  toggleMovielist={this.toggleMovielist}
                  toggleSettings={this.toggleSettings}
                  onToggleShowHiddenThumbsClick={this.onToggleShowHiddenThumbsClick}
                  onThumbInfoClick={this.onThumbInfoClick}
                  onImportMoviePrint={this.onImportMoviePrint}
                  onClearMovieList={this.onClearMovieList}
                  onSetViewClick={this.onSetViewClick}
                  openMoviesDialog={this.openMoviesDialog}
                  checkForUpdates={this.checkForUpdates}
                  onOpenFeedbackForm={this.onOpenFeedbackForm}
                  isCheckingForUpdates={this.state.isCheckingForUpdates}
                  scaleValueObject={scaleValueObject}
                  isGridView
                />
                {file && (
                  <FloatingMenu
                    key={currentSheetId} // adding key so component updates on sheet change
                    visibilitySettings={visibilitySettings}
                    settings={settings}
                    scaleValueObject={scaleValueObject}
                    sheetType={currentSheetType}
                    sheetView={currentSheetView}
                    fileMissingStatus={file.fileMissingStatus}
                    toggleMovielist={this.toggleMovielist}
                    onAddIntervalSheetClick={this.onAddIntervalSheetClick}
                    onChangeFaceUniquenessThreshold={this.onChangeFaceUniquenessThreshold}
                    onAddFaceSheetClick={this.onAddFaceSheetClick}
                    onScanMovieListItemClick={this.onScanMovieListItemClick}
                    onSortSheet={this.onSortSheet}
                    onFilterSheet={this.onFilterSheet}
                    onDuplicateSheetClick={this.onDuplicateSheetClick}
                    onChangeSheetViewClick={this.onChangeSheetViewClick}
                    hasParent={currentHasParent}
                    onBackToParentClick={this.onBackToParentClick}
                    onChangeDefaultZoomLevel={this.onChangeDefaultZoomLevel}
                    onSetViewClick={this.onSetViewClick}
                    onShowAllThumbs={this.onShowAllThumbs}
                    currentSheetFilter={currentSheetFilter}
                    onUpdateSheetFilter={this.onUpdateSheetFilter}
                    onToggleShowHiddenThumbsClick={this.onToggleShowHiddenThumbsClick}
                    onThumbInfoClick={this.onThumbInfoClick}
                    onToggleHeaderClick={this.onToggleHeaderClick}
                    onToggleImagesClick={this.onToggleImagesClick}
                    onToggleFaceRectClick={this.onToggleFaceRectClick}
                    optimiseGridLayout={this.optimiseGridLayout}
                    toggleSettings={this.toggleSettings}
                  />
                )}
                <div
                  className={`${styles.SiteContent}`}
                  ref={el => {
                    this.siteContent = el;
                  }}
                  style={{
                    height: `calc(100vh - ${MENU_HEADER_HEIGHT + MENU_FOOTER_HEIGHT}px)`,
                  }}
                >
                  <Popup
                    trigger={
                      <div
                        className={`${styles.openCloseMovieList} ${styles.ItemMovielist} ${
                          visibilitySettings.showMovielist ? styles.ItemMovielistAnim : ''
                        }`}
                        onClick={this.toggleMovielist}
                        data-tid={visibilitySettings.showMovielist === false ? 'showMovieListBtn' : 'hideMovieListBtn'}
                      >
                        <Icon
                          className={`${styles.normalButton} ${
                            visibilitySettings.showMovielist === false ? '' : styles.selected
                          }`}
                          style={{
                            marginRight: '16px',
                            marginTop: '18px',
                            marginLeft: '50px',
                          }}
                          size="large"
                          name={visibilitySettings.showMovielist ? 'angle left' : 'angle right'}
                        />
                      </div>
                    }
                    mouseEnterDelay={1000}
                    on={['hover']}
                    position="right center"
                    className={stylesPop.popup}
                    content={
                      visibilitySettings.showMovielist === false ? (
                        <span>
                          Show Movie and Sheets list <mark>1</mark>
                        </span>
                      ) : (
                        <span>
                          Hide Movie list <mark>1</mark>
                        </span>
                      )
                    }
                  />
                  <div
                    className={`${styles.ItemSideBar} ${styles.ItemMovielist} ${
                      visibilitySettings.showMovielist ? styles.ItemMovielistAnim : ''
                    }`}
                  >
                    <FileList
                      files={files}
                      settings={settings}
                      visibilitySettings={visibilitySettings}
                      onFileListElementClick={this.onFileListElementClick}
                      onOpenFileExplorer={this.onOpenFileExplorer}
                      onAddIntervalSheetClick={this.onAddIntervalSheetClick}
                      posterobjectUrlObjects={filteredPosterFrameObjectUrlObjects}
                      sheetsByFileId={sheetsByFileId}
                      onChangeSheetViewClick={this.onChangeSheetViewClick}
                      onSubmitMoviePrintNameClick={this.onSubmitMoviePrintNameClick}
                      onSetSheetClick={this.onSetSheetClick}
                      onDuplicateSheetClick={this.onDuplicateSheetClick}
                      onConvertToIntervalBasedClick={this.onConvertToIntervalBasedClick}
                      onExportSheetClick={this.onExportSheetClick}
                      onScanMovieListItemClick={this.onScanMovieListItemClick}
                      onReplaceMovieListItemClick={this.onReplaceMovieListItemClick}
                      onEditTransformListItemClick={this.onEditTransformListItemClick}
                      onRemoveMovieListItem={this.onRemoveMovieListItem}
                      onDeleteSheetClick={this.onDeleteSheetClick}
                      currentSheetId={currentSheetId}
                    />
                  </div>
                  <Popup
                    trigger={
                      <div
                        className={`${styles.openCloseSettings} ${styles.ItemSettings} ${
                          visibilitySettings.showSettings ? styles.ItemSettingsAnim : ''
                        }`}
                        onClick={this.toggleSettings}
                        data-tid={visibilitySettings.showSettings === false ? 'moreSettingsBtn' : 'hideSettingsBtn'}
                      >
                        <Icon
                          className={`${styles.normalButton} ${
                            visibilitySettings.showSettings === false ? '' : styles.selected
                          }`}
                          style={{
                            // marginRight: '16px',
                            marginTop: '18px',
                            marginLeft: '6px',
                          }}
                          size="large"
                          name={visibilitySettings.showSettings ? 'angle right' : 'angle left'}
                        />
                      </div>
                    }
                    mouseEnterDelay={1000}
                    on={['hover']}
                    position="left center"
                    className={stylesPop.popup}
                    content={
                      visibilitySettings.showSettings === false ? (
                        <span>
                          Show settings <mark>3</mark>
                        </span>
                      ) : (
                        <span>
                          Hide settings <mark>3</mark>
                        </span>
                      )
                    }
                  />
                  <div
                    className={`${styles.ItemSideBar} ${styles.ItemSettings} ${
                      visibilitySettings.showSettings ? styles.ItemSettingsAnim : ''
                    }`}
                  >
                    <SettingsList
                      settings={settings}
                      visibilitySettings={visibilitySettings}
                      file={file}
                      sheetType={currentSheetType}
                      sheetName={currentSheetName}
                      columnCountTemp={this.state.columnCountTemp}
                      thumbCountTemp={this.state.thumbCountTemp}
                      thumbCount={this.state.thumbCount}
                      rowCountTemp={Math.ceil(this.state.thumbCountTemp / this.state.columnCountTemp)}
                      columnCount={this.state.columnCount}
                      rowCount={Math.ceil(this.state.thumbCount / this.state.columnCount)}
                      reCapture={this.state.reCapture}
                      onChangeColumn={this.onChangeColumn}
                      onChangeColumnAndApply={this.onChangeColumnAndApply}
                      onChangeRow={this.onChangeRow}
                      onChangeShowFaceRectClick={this.onChangeShowFaceRectClick}
                      onShowPaperPreviewClick={this.onShowPaperPreviewClick}
                      onOutputPathFromMovieClick={this.onOutputPathFromMovieClick}
                      onPaperAspectRatioClick={this.onPaperAspectRatioClick}
                      onDetectInOutPointClick={this.onDetectInOutPointClick}
                      onReCaptureClick={this.onReCaptureClick}
                      onApplyNewGridClick={this.onApplyNewGridClick}
                      onCancelClick={this.onCancelClick}
                      onChangeMargin={this.onChangeMargin}
                      onChangeOutputJpgQuality={this.onChangeOutputJpgQuality}
                      onChangeThumbJpgQuality={this.onChangeThumbJpgQuality}
                      onChangeFaceSizeThreshold={this.onChangeFaceSizeThreshold}
                      onChangeFaceConfidenceThreshold={this.onChangeFaceConfidenceThreshold}
                      onChangeFaceUniquenessThreshold={this.onChangeFaceUniquenessThreshold}
                      onChangeFrameinfoScale={this.onChangeFrameinfoScale}
                      onChangeFrameinfoMargin={this.onChangeFrameinfoMargin}
                      onChangeMinDisplaySceneLength={this.onChangeMinDisplaySceneLength}
                      sceneArray={scenes}
                      secondsPerRowTemp={currentSecondsPerRow}
                      onChangeSceneDetectionThreshold={this.onChangeSceneDetectionThreshold}
                      onChangeTimelineViewSecondsPerRow={this.onChangeTimelineViewSecondsPerRow}
                      onChangeTimelineViewWidthScale={this.onChangeTimelineViewWidthScale}
                      onTimelineViewFlowClick={this.onTimelineViewFlowClick}
                      onToggleHeaderClick={this.onToggleHeaderClick}
                      onShowPathInHeaderClick={this.onShowPathInHeaderClick}
                      onShowDetailsInHeaderClick={this.onShowDetailsInHeaderClick}
                      onShowTimelineInHeaderClick={this.onShowTimelineInHeaderClick}
                      onRoundedCornersClick={this.onRoundedCornersClick}
                      onShowHiddenThumbsClick={this.onShowHiddenThumbsClick}
                      onThumbInfoClick={this.onThumbInfoClick}
                      onChangeDefaultMoviePrintName={this.onChangeDefaultMoviePrintName}
                      onChangeDefaultSingleThumbName={this.onChangeDefaultSingleThumbName}
                      onChangeDefaultAllThumbsName={this.onChangeDefaultAllThumbsName}
                      onChangeOutputPathClick={this.onChangeOutputPathClick}
                      onFrameinfoPositionClick={this.onFrameinfoPositionClick}
                      onOutputFormatClick={this.onOutputFormatClick}
                      onThumbFormatClick={this.onThumbFormatClick}
                      onCachedFramesSizeClick={this.onCachedFramesSizeClick}
                      onOverwriteClick={this.onOverwriteClick}
                      onIncludeIndividualClick={this.onIncludeIndividualClick}
                      onEmbedFrameNumbersClick={this.onEmbedFrameNumbersClick}
                      onEmbedFilePathClick={this.onEmbedFilePathClick}
                      onOpenFileExplorerAfterSavingClick={this.onOpenFileExplorerAfterSavingClick}
                      onThumbnailScaleClick={this.onThumbnailScaleClick}
                      onMoviePrintWidthClick={this.onMoviePrintWidthClick}
                      onShotDetectionMethodClick={this.onShotDetectionMethodClick}
                      onMoviePrintBackgroundColorClick={this.onMoviePrintBackgroundColorClick}
                      scaleValueObject={scaleValueObject}
                      runSceneDetection={this.runSceneDetection}
                      fileScanRunning={this.state.fileScanRunning}
                      showChart={this.state.showChart}
                      onToggleDetectionChart={this.onToggleDetectionChart}
                      recaptureAllFrames={this.recaptureAllFrames}
                      isGridView={isGridView}
                    />
                  </div>
                  <div
                    className={`${styles.ItemVideoPlayer} ${
                      visibilitySettings.showMovielist ? styles.ItemMainLeftAnim : ''
                    }`}
                    style={{
                      top: `${MENU_HEADER_HEIGHT + settings.defaultBorderMargin}px`,
                      transform:
                        visibilitySettings.defaultView === VIEW.PLAYERVIEW
                          ? `translate(0px, 0px)`
                          : `translate(0, ${(scaleValueObject.videoPlayerHeight +
                              DEFAULT_VIDEO_PLAYER_CONTROLLER_HEIGHT) *
                              -1}px)`,
                      overflow: visibilitySettings.defaultView === VIEW.PLAYERVIEW ? 'visible' : 'hidden',
                    }}
                  >
                    {(platformRuntime.kind === 'native' || opencvVideo !== undefined) && file && (
                      <VideoPlayer
                        ref={this.videoPlayer}
                        settings={settings}
                        sheetName={currentSheetName}
                        file={file}
                        fileWidth={file.width}
                        fileHeight={file.height}
                        frameCount={file.frameCount}
                        useRatio={file.useRatio}
                        fps={file.fps}
                        path={file.path || ''}
                        currentSheetId={settings.currentSheetId}
                        frameSize={settings.defaultCachedFramesSize}
                        defaultSheetView={defaultSheetView}
                        sheetType={currentSheetType}
                        keyObject={this.state.keyObject}
                        opencvVideo={opencvVideo}
                        containerWidth={this.state.containerWidth}
                        aspectRatioInv={scaleValueObject.aspectRatioInv}
                        height={scaleValueObject.videoPlayerHeight}
                        width={scaleValueObject.videoPlayerWidth}
                        objectUrlObjects={filteredObjectUrlObjects}
                        arrayOfCuts={this.props.arrayOfCuts}
                        allScenes={allScenes}
                        scenes={scenes}
                        thumbs={allThumbs}
                        selectedThumb={
                          this.state.selectedThumbsArray.length !== 0 ? this.state.selectedThumbsArray[0] : undefined
                        }
                        jumpToFrameNumber={this.state.jumpToFrameNumber}
                        setOrToggleDefaultSheetView={this.setOrToggleDefaultSheetView}
                        onThumbDoubleClick={this.onViewToggle}
                        onChangeThumb={this.onChangeThumb}
                        onAddThumb={this.onAddThumb}
                        onSelectThumbMethod={this.onSelectThumbMethod}
                        onCutSceneClick={this.onCutSceneClick}
                        onMergeSceneClick={this.onMergeSceneClick}
                      />
                    )}
                  </div>
                  <div
                    ref={r => {
                      this.divOfSortedVisibleThumbGridRef = r;
                    }}
                    className={`${styles.ItemMain} ${visibilitySettings.showMovielist ? styles.ItemMainLeftAnim : ''} ${
                      visibilitySettings.showSettings ? styles.ItemMainRightAnim : ''
                    } ${visibilitySettings.showSettings ? styles.ItemMainEdit : ''} ${
                      visibilitySettings.defaultView === VIEW.PLAYERVIEW ? styles.ItemMainTopAnim : ''
                    }`}
                    style={{
                      width:
                        // use window width if any of these are true
                        defaultSheetView === SHEET_VIEW.TIMELINEVIEW ||
                        file === undefined ||
                        scaleValueObject.newMoviePrintWidth < this.state.containerWidth // if smaller, width has to be undefined otherwise the center align does not work
                          ? undefined
                          : scaleValueObject.newMoviePrintWidth,
                      marginTop:
                        visibilitySettings.defaultView !== VIEW.PLAYERVIEW
                          ? `${FLOATING_MENU_RESERVED_HEIGHT}px`
                          : `${scaleValueObject.videoPlayerHeight + settings.defaultBorderMargin * 2 + FLOATING_MENU_RESERVED_HEIGHT}px`,
                      minHeight:
                        visibilitySettings.defaultView !== VIEW.PLAYERVIEW
                          ? `calc(100vh - ${MENU_HEADER_HEIGHT + MENU_FOOTER_HEIGHT + FLOATING_MENU_RESERVED_HEIGHT}px)`
                          : undefined,
                      // backgroundImage: `url(${paperBorderPortrait})`,
                      backgroundImage:
                        (visibilitySettings.showSettings && settings.defaultShowPaperPreview) ||
                        (file && visibilitySettings.defaultView !== VIEW.PLAYERVIEW && settings.defaultShowPaperPreview)
                          ? `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='${
                              settings.defaultPaperAspectRatioInv < scaleValueObject.moviePrintAspectRatioInv
                                ? scaleValueObject.newMoviePrintHeight / settings.defaultPaperAspectRatioInv
                                : scaleValueObject.newMoviePrintWidth
                            }' height='${
                              settings.defaultPaperAspectRatioInv < scaleValueObject.moviePrintAspectRatioInv
                                ? scaleValueObject.newMoviePrintHeight
                                : scaleValueObject.newMoviePrintWidth * settings.defaultPaperAspectRatioInv
                            }' style='background-color: rgba(245,245,245,${
                              visibilitySettings.showSettings ? 1 : 0.02
                            });'></svg>")`
                          : undefined,
                      backgroundRepeat: 'no-repeat',
                      backgroundPosition: `calc(50% - ${DEFAULT_MIN_MOVIEPRINTWIDTH_MARGIN / 2}px) 50%`,
                    }}
                  >
                    {file || visibilitySettings.showSettings || this.state.loadingFirstFile ? (
                      <>
                        <Conditional
                          // when in playerview use defaultSheetview which is used as cut and change modes, else use sheetView from sheet
                          if={
                            visibilitySettings.defaultView === VIEW.PLAYERVIEW
                              ? defaultSheetView !== SHEET_VIEW.TIMELINEVIEW
                              : currentSheetView !== SHEET_VIEW.TIMELINEVIEW
                          }
                        >
                          <SortedVisibleThumbGrid
                            emptyColorsArray={this.state.emptyColorsArray}
                            sheetView={currentSheetView}
                            sheetType={currentSheetType}
                            sheetName={currentSheetName}
                            view={visibilitySettings.defaultView}
                            currentSheetId={settings.currentSheetId}
                            settings={settings}
                            sheetsByFileId={sheetsByFileId}
                            file={file}
                            inputRef={r => {
                              this.sortedVisibleThumbGridRef = r;
                            }}
                            keyObject={this.state.keyObject}
                            onAddThumbClick={this.onAddThumbClick}
                            onJumpToCutThumbClick={this.onJumpToCutThumbClick}
                            onScrubClick={this.onScrubClick}
                            onExpandClick={this.onExpandClick}
                            onThumbDoubleClick={this.onViewToggle}
                            scaleValueObject={scaleValueObject}
                            moviePrintWidth={scaleValueObject.newMoviePrintWidth}
                            selectedThumbsArray={this.state.selectedThumbsArray}
                            onSelectThumbMethod={this.onSelectThumbMethod}
                            defaultOutputPath={settings.defaultOutputPath}
                            defaultOutputPathFromMovie={settings.defaultOutputPathFromMovie}
                            defaultShowDetailsInHeader={settings.defaultShowDetailsInHeader}
                            defaultShowHeader={settings.defaultShowHeader}
                            defaultShowImages={settings.defaultShowImages}
                            defaultShowPathInHeader={settings.defaultShowPathInHeader}
                            defaultShowTimelineInHeader={settings.defaultShowTimelineInHeader}
                            defaultThumbInfo={settings.defaultThumbInfo}
                            defaultThumbInfoRatio={settings.defaultThumbInfoRatio}
                            showMovielist={visibilitySettings.showMovielist}
                            showSettings={visibilitySettings.showSettings}
                            thumbCount={this.state.thumbCountTemp}
                            objectUrlObjects={filteredObjectUrlObjects}
                            thumbs={this.props.thumbs}
                            isViewForPrinting={false}
                            frameSize={settings.defaultCachedFramesSize}
                            isGridView={isGridView}
                            ageFilterEnabled={ageFilter.enabled}
                            uniqueFilterEnabled={uniqueFilter.enabled}
                            faceCountFilterEnabled={faceCountFilter.enabled}
                            faceOccurrenceFilterEnabled={faceOccurrenceFilter.enabled}
                            sizeFilterEnabled={sizeFilter.enabled}
                            genderFilterEnabled={genderFilter.enabled}
                            isExpanded={faceIdFilter.enabled}
                          />
                        </Conditional>
                        <Conditional
                          // when in playerview use defaultSheetview which is used as cut and change modes, else use sheetView from sheet
                          if={
                            visibilitySettings.defaultView === VIEW.PLAYERVIEW
                              ? defaultSheetView === SHEET_VIEW.TIMELINEVIEW
                              : currentSheetView === SHEET_VIEW.TIMELINEVIEW
                          }
                        >
                          <SortedVisibleSceneGrid
                            sheetView={currentSheetView}
                            sheetType={currentSheetType}
                            view={visibilitySettings.defaultView}
                            file={file}
                            sheetsByFileId={sheetsByFileId}
                            currentSheetId={settings.currentSheetId}
                            frameCount={file ? file.frameCount : undefined}
                            inputRef={r => {
                              this.sortedVisibleThumbGridRef = r;
                            }}
                            keyObject={this.state.keyObject}
                            selectedThumbsArray={this.state.selectedThumbsArray}
                            onSelectThumbMethod={this.onSelectThumbMethod}
                            onDeselectThumbMethod={this.onDeselectThumbMethod}
                            onThumbDoubleClick={this.onViewToggle}
                            onJumpToCutSceneClick={this.onJumpToCutSceneClick}
                            onExpandClick={this.onExpandClick}
                            moviePrintWidth={scaleValueObject.newMoviePrintTimelineWidth}
                            moviePrintRowHeight={scaleValueObject.newTimelineRowHeight}
                            scaleValueObject={scaleValueObject}
                            scenes={visibilitySettings.defaultView === VIEW.PLAYERVIEW ? allScenes : scenes}
                            settings={settings}
                            showMovielist={visibilitySettings.showMovielist}
                            showSettings={visibilitySettings.showSettings}
                            objectUrlObjects={filteredObjectUrlObjects}
                            thumbs={this.props.allThumbs}
                            currentSheetId={settings.currentSheetId}
                          />
                        </Conditional>
                        {false && (
                          <div
                            style={{
                              // background: 'green',
                              pointerEvents: 'none',
                              border: '5px solid green',
                              width: scaleValueObject.newMoviePrintTimelineWidth,
                              height: scaleValueObject.newMoviePrintTimelineHeight,
                              position: 'absolute',
                              left: visibilitySettings.showSettings ? '' : '50%',
                              top: '50%',
                              marginLeft: visibilitySettings.showSettings
                                ? ''
                                : scaleValueObject.newMoviePrintTimelineWidth / -2,
                              marginTop: scaleValueObject.newMoviePrintTimelineHeight / -2,
                            }}
                          />
                        )}
                      </>
                    ) : (
                      <div className={styles.ItemMainStartupContainer}>
                        <img
                          data-tid="startupImg"
                          src={startupImg}
                          style={{
                            width: `calc(100vw - ${MENU_HEADER_HEIGHT + MENU_FOOTER_HEIGHT}px)`,
                            height: `calc(100vh - ${MENU_HEADER_HEIGHT + MENU_FOOTER_HEIGHT}px)`,
                            maxWidth: 1000,
                            maxHeight: 500,
                            margin: 'auto',
                          }}
                          alt=""
                        />
                      </div>
                    )}
                  </div>
                </div>
                <Modal
                  open={this.state.showFeedbackForm}
                  onClose={() => this.setState({ intendToCloseFeedbackForm: true })}
                  closeIcon
                  // closeOnEscape={false}
                  // closeOnRootNodeClick={false}
                  // basic
                  // size='fullscreen'
                  // style={{
                  //   marginTop: 0,
                  //   height: '80vh',
                  // }}
                  className={styles.feedbackFormModal}
                  onMount={() => {
                    setTimeout(() => {
                      this.webviewRef.current.addEventListener('ipc-message', event => {
                        // log.debug(event);
                        log.debug(event.channel);
                        if (event.channel === 'wpcf7mailsent') {
                          const rememberEmail =
                            event.args[0].findIndex(argument => argument.name === 'checkbox-remember-email[]') >= 0;
                          if (rememberEmail) {
                            const emailAddressFromForm = event.args[0].find(argument => argument.name === 'your-email')
                              .value;
                            dispatch(setEmailAddress(emailAddressFromForm));
                          }
                          this.onCloseFeedbackForm();
                        }
                      });
                      // stop showing loader when done loading
                      this.webviewRef.current.addEventListener('did-stop-loading', () => {
                        this.setState({
                          feedbackFormIsLoading: false,
                        });
                      });
                    }, 300); // wait a tiny bit until webview is mounted
                  }}
                >
                  <Modal.Content
                    // scrolling
                    style={
                      {
                        // overflow: 'auto',
                        // height: '80vh',
                      }
                    }
                  >
                    {feedbackFormIsLoading && (
                      <Dimmer active inverted>
                        <Loader inverted>Loading</Loader>
                      </Dimmer>
                    )}
                    <webview
                      autosize="true"
                      // nodeintegration='true'
                      // disablewebsecurity='true'
                      className={styles.feedbackFormWebView}
                      preload="./webViewPreload.js"
                      ref={this.webviewRef}
                      src={`${URL_FEEDBACK_FORM}?app-version=${encodeURIComponent(
                        this.state.appInfo
                          ? `${this.state.appInfo.platform}-${this.state.appInfo.systemVersion || 'unknown'}-${this.state.appInfo.name}-${this.state.appInfo.version}`
                          : 'unknown',
                      )}&your-email=${settings.emailAddress}`}
                    />
                    <Modal
                      open={this.state.intendToCloseFeedbackForm}
                      basic
                      size="mini"
                      style={{
                        position: 'absolute',
                        left: '50%',
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                        margin: 'auto !important',
                      }}
                    >
                      <Modal.Content>
                        <p>Close the feedback form?</p>
                      </Modal.Content>
                      <Modal.Actions>
                        <Button
                          basic
                          color="red"
                          inverted
                          onClick={() => this.setState({ intendToCloseFeedbackForm: false })}
                        >
                          <Icon name="remove" /> Cancel
                        </Button>
                        <Button
                          color="green"
                          inverted
                          onClick={() => this.setState({ showFeedbackForm: false, intendToCloseFeedbackForm: false })}
                        >
                          <Icon name="checkmark" /> Close
                        </Button>
                      </Modal.Actions>
                    </Modal>
                  </Modal.Content>
                </Modal>
                <Footer
                  visibilitySettings={visibilitySettings}
                  file={file}
                  onSaveMoviePrint={this.onSaveMoviePrint}
                  onSaveAllMoviePrints={this.onSaveAllMoviePrints}
                  onOpenFileExplorer={this.onOpenFileExplorer}
                  savingMoviePrint={this.state.savingMoviePrint}
                  savingAllMoviePrints={this.state.savingAllMoviePrints}
                  sheetView={currentSheetView}
                  defaultView={visibilitySettings.defaultView}
                />
              </div>
              {(platformRuntime.kind === 'native' || opencvVideo !== undefined) && showScrubWindow && (
                <Scrub
                  opencvVideo={opencvVideo}
                  file={file}
                  settings={settings}
                  sheetType={currentSheetType}
                  objectUrlObjects={filteredObjectUrlObjects}
                  keyObject={this.state.keyObject}
                  scrubWindowTriggerTime={this.state.scrubWindowTriggerTime}
                  scrubScene={this.state.scrubScene}
                  scrubThumb={this.state.scrubThumb}
                  scrubThumbLeft={this.state.scrubThumbLeft}
                  scrubThumbRight={this.state.scrubThumbRight}
                  scaleValueObject={scaleValueObject}
                  containerWidth={this.state.containerWidth}
                  containerHeight={this.state.containerHeight}
                  onScrubReturn={this.onScrubReturn}
                />
              )}
              {this.state.showChart && (
                <div
                  className={styles.chart}
                  style={{
                    height: `${chartHeight}px`,
                  }}
                >
                  <Line
                    data={this.state.chartData}
                    // width={scaleValueObject.newMoviePrintWidth}
                    // width={this.state.containerWidth}
                    height={chartHeight}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      barPercentage: 1.0,
                      categoryPercentage: 1.0,
                      elements: {
                        line: {
                          tension: 0, // disables bezier curves
                        },
                      },
                      animation: {
                        duration: 0, // general animation time
                      },
                      hover: {
                        animationDuration: 0, // duration of animations when hovering an item
                      },
                      responsiveAnimationDuration: 0, // animation duration after a resize
                    }}
                  />
                </div>
              )}
              {this.state.showTransformModal && (
                <EditTransformModal
                  showTransformModal={this.state.showTransformModal}
                  onClose={() => this.setState({ showTransformModal: false })}
                  onChangeTransform={this.onChangeTransform}
                  fileId={this.state.fileIdToTransform}
                  transformObject={fileToTransform !== undefined ? fileToTransform.transformObject : undefined}
                  originalWidth={fileToTransform !== undefined ? fileToTransform.originalWidth : undefined}
                  originalHeight={fileToTransform !== undefined ? fileToTransform.originalHeight : undefined}
                  width={fileToTransform !== undefined ? fileToTransform.width : undefined}
                  height={fileToTransform !== undefined ? fileToTransform.height : undefined}
                  objectUrl={
                    fileToTransform !== undefined
                      ? filteredPosterFrameObjectUrlObjects[fileToTransform.posterFrameId]
                      : undefined
                  }
                />
              )}
              <Modal
                open={this.state.savingAllMoviePrints}
                basic
                size="tiny"
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  transform: 'translate(-50%, -50%)',
                  margin: 'auto !important',
                }}
              >
                <Container textAlign="center">
                  <Header as="h2" inverted>
                    {`Saving ${this.state.sheetsToPrint.filter(item => item.status === 'done').length + 1} of ${
                      this.state.sheetsToPrint.filter(item => item.status !== 'undefined').length
                    } MoviePrints`}
                  </Header>
                  {!fileToPrint && <Loader active size="mini" inline />}
                  {fileToPrint || ' '}
                  <Progress
                    percent={
                      ((this.state.sheetsToPrint.filter(item => item.status === 'done').length + 1.0) /
                        this.state.sheetsToPrint.filter(item => item.status !== 'undefined').length) *
                      100
                    }
                    size="tiny"
                    indicating
                    inverted
                  />
                  <Divider hidden />
                  <Button color="red" onClick={() => this.setState({ savingAllMoviePrints: false })}>
                    <Icon name="remove" /> Cancel
                  </Button>
                </Container>
              </Modal>
              <ToastContainer
                transition={Zoom}
                draggable={false}
                hideProgressBar
                progressClassName={stylesPop.toastProgress}
              />
              {dropzoneActive && (
                <div
                  className={`${styles.dropzoneshow} ${isDragAccept ? styles.dropzoneshowAccept : ''} ${
                    isDragReject ? styles.dropzoneshowReject : ''
                  }`}
                >
                  <div className={styles.dropzoneshowContent}>
                    {`${
                      isDragAccept
                        ? this.state.keyObject.altKey
                          ? 'CLEAR LIST AND ADD MOVIES'
                          : 'ADD MOVIES TO LIST'
                        : ''
                    } ${isDragReject ? 'NOT ALLOWED' : ''}`}
                    <div className={styles.dropZoneSubline}>
                      {`${
                        isDragAccept
                          ? this.state.keyObject.altKey
                            ? ''
                            : 'PRESS ALT TO CLEAR LIST AND ADD MOVIES'
                          : ''
                      }`}
                    </div>
                  </div>
                </div>
              )}

              {platformRuntime.kind === 'native' && this.state.nativeExportData && (
                <div
                  id="nativeMoviePrintExportStage"
                  aria-hidden="true"
                  style={{
                    position: 'fixed',
                    left: '-32000px',
                    top: 0,
                    zIndex: -1,
                    pointerEvents: 'none',
                  }}
                >
                  <WorkerApp
                    key={this.state.nativeExportData.sheetId}
                    sentData={this.state.nativeExportData}
                    onComplete={() => this.setState({ nativeExportData: undefined })}
                  />
                </div>
              )}
            </div>
          );
        }}
      </Dropzone>
    );
  }
}

const mapStateToProps = state => {
  const { visibilitySettings } = state;
  const { settings, sheetsByFileId, files } = state.undoGroup.present;
  const { currentFileId, currentSheetId } = settings;
  const sheetsArray =
    sheetsByFileId[currentFileId] === undefined ? [] : Object.getOwnPropertyNames(sheetsByFileId[currentFileId]);
  const allThumbs =
    sheetsByFileId[currentFileId] === undefined || sheetsByFileId[currentFileId][settings.currentSheetId] === undefined
      ? undefined
      : sheetsByFileId[currentFileId][settings.currentSheetId].thumbsArray;
  const allScenes =
    sheetsByFileId[currentFileId] === undefined || sheetsByFileId[currentFileId][settings.currentSheetId] === undefined
      ? undefined
      : sheetsByFileId[currentFileId][settings.currentSheetId].sceneArray;
  const arrayOfCuts = allScenes === undefined ? [] : allScenes.map(scene => scene.start);

  const currentSecondsPerRow = getSecondsPerRow(sheetsByFileId, currentFileId, currentSheetId, settings);
  const currentSheetFilter = getSheetFilter(sheetsByFileId, currentFileId, currentSheetId);
  const currentSheetName = getSheetName(sheetsByFileId, currentFileId, currentSheetId);
  const currentSheetType = getSheetType(sheetsByFileId, currentFileId, currentSheetId, settings);
  const currentSheetView = getSheetView(sheetsByFileId, currentFileId, currentSheetId, visibilitySettings);
  const currentHasParent = getParentSheetId(sheetsByFileId, currentFileId, currentSheetId) !== undefined;

  return {
    sheetsArray,
    sheetsByFileId,
    thumbs: getVisibleThumbs(allThumbs, visibilitySettings.visibilityFilter),
    allThumbs,
    currentFileId,
    currentHasParent,
    currentSecondsPerRow,
    currentSheetFilter,
    currentSheetName,
    currentSheetType,
    currentSheetView,
    currentSheetId,
    files,
    file: files.find(file => file.id === currentFileId),
    allScenes,
    scenes: getVisibleThumbs(allScenes, visibilitySettings.visibilityFilter),
    arrayOfCuts,
    settings,
    visibilitySettings,
    defaultThumbCount: settings.defaultThumbCount,
    defaultColumnCount: settings.defaultColumnCount,
  };
};

App.contextTypes = {
  store: PropTypes.object,
};

App.defaultProps = {
  currentFileId: undefined,
  currentSheetId: undefined,
  file: undefined,
  files: [],
  thumbs: [],
  sheetsByFileId: {},
  scenes: [],
};

App.propTypes = {
  dispatch: PropTypes.func.isRequired,
  currentFileId: PropTypes.string,
  currentSheetId: PropTypes.string,
  file: PropTypes.shape({
    id: PropTypes.string,
    width: PropTypes.number,
    height: PropTypes.number,
    columnCount: PropTypes.number,
    path: PropTypes.string,
    useRatio: PropTypes.bool,
  }),
  settings: PropTypes.object.isRequired,
  files: PropTypes.array,
  thumbs: PropTypes.array,
  sheetsByFileId: PropTypes.object,
  allScenes: PropTypes.array,
  scenes: PropTypes.array,
  visibilitySettings: PropTypes.object.isRequired,
};

export default connect(mapStateToProps)(App);
