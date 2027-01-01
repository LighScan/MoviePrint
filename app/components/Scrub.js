// @flow

import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { Popup } from 'semantic-ui-react';
import log from '../utils/logger';
import styles from './Scrub.css';
import stylesPop from './Popup.css';
import {
  getScrubFrameNumber,
  getSceneScrubFrameNumber,
  mapRange,
  getThumbInfoValue,
  setPosition,
} from '../utils/utils';
import { getCropRect, transformMat } from '../utils/utilsForOpencv';
import transparent from '../img/Thumb_TRANSPARENT.png';
import { RotateFlags } from '../utils/openCVProperties';
import { MENU_FOOTER_HEIGHT, MENU_HEADER_HEIGHT, SHEET_TYPE, TRANSFORMOBJECT_INIT } from '../utils/constants';
import { resolveRendererRuntimeAdapter } from '../utils/runtimeAdapter';

const platformRuntime = resolveRendererRuntimeAdapter();
type OpenCVRuntime = {
  COLOR_GRAY2RGBA: number,
  COLOR_BGR2RGBA: number,
};

const opencv: OpenCVRuntime | void = undefined;

type ScrubProps = {
  [string]: any,
};

type ScrubState = {
  [string]: any,
};

class Scrub extends Component<ScrubProps, ScrubState> {
  nativeFrameRequestId: number;

  nativeLatestFrameNumber: number | void;

  nativePendingFrameNumber: number | void;

  nativeFrameDecodeInProgress: boolean;

  nativePreviewCache: Map<number, any>;

  unsubscribePressure: ?() => void;

  previewBytes: number = 8 * 1024 * 1024;

  opencvVideoCanvasRef: HTMLCanvasElement | null = null;

  constructor(props: ScrubProps) {
    super(props);

    this.state = {
      cropRect: undefined,
      leftOfScrubMovie: undefined,
      rightOfScrubMovie: undefined,
      scrubFrameNumber: undefined,
      scrubInfo: undefined,
      scrubLineOnTimelineValue: undefined,
      scrubLineValue: undefined,
      scrubThumbLineValue: undefined,
      timeLineCutIn: undefined,
      timeLineCutOut: undefined,
      timeLineScrubThumb: undefined,
    };

    this.nativeFrameRequestId = 0;
    this.nativeLatestFrameNumber = undefined;
    this.nativePendingFrameNumber = undefined;
    this.nativeFrameDecodeInProgress = false;
    this.nativePreviewCache = new Map();
  }

  componentDidMount(): void {
    if (platformRuntime.kind === 'native') {
      this.unsubscribePressure = platformRuntime.subscribe('memory-pressure', (_event, level) => {
        this.previewBytes = (level === 'normal' ? 8 : 1) * 1024 * 1024;
        if (level !== 'normal') this.nativePreviewCache.clear();
      });
    }
    const myInitialState = this.getInitialStateObject();
    this.updateOpencvVideoCanvas(0);
    this.setState(myInitialState);
    console.log('Scrub.js - componentDidMount');
  }

  getInitialStateObject = (): ScrubState => {
    const { file, opencvVideo, scaleValueObject, scrubThumb, scrubThumbLeft, scrubThumbRight, settings } = this.props;
    const { transformObject = TRANSFORMOBJECT_INIT } = file;

    const timeLineCutIn = mapRange(scrubThumbLeft.frameNumber, 0, file.frameCount, 0, scaleValueObject.containerWidth);
    const timeLineScrubThumb = mapRange(scrubThumb.frameNumber, 0, file.frameCount, 0, scaleValueObject.containerWidth);
    const timeLineCutOut = mapRange(
      scrubThumbRight.frameNumber,
      0,
      file.frameCount,
      0,
      scaleValueObject.containerWidth,
    );
    const leftOfScrubMovie = scaleValueObject.containerWidth / 2 - scaleValueObject.scrubMovieWidth / 2;
    const rightOfScrubMovie = leftOfScrubMovie + scaleValueObject.scrubMovieWidth;
    const scrubThumbLineValue = mapRange(
      scrubThumb.frameNumber,
      scrubThumbLeft.frameNumber,
      scrubThumbRight.frameNumber,
      leftOfScrubMovie,
      rightOfScrubMovie,
    );

    // show timecode if hideInfo
    const scrubInfo = settings.defaultThumbInfo === 'hideInfo' ? 'timecode' : settings.defaultThumbInfo;

    const cropRect = getCropRect(opencvVideo, transformObject);

    console.log(transformObject);

    return {
      cropRect,
      leftOfScrubMovie,
      rightOfScrubMovie,
      scrubInfo,
      scrubThumbLineValue,
      thisTransformObject: transformObject,
      timeLineCutIn,
      timeLineCutOut,
      timeLineScrubThumb,
    };
  };

  onScrubMouseMoveWithStop = (e: any): void => {
    const {
      file,
      keyObject,
      containerHeight,
      scaleValueObject,
      scrubScene,
      scrubThumb,
      scrubThumbLeft,
      scrubThumbRight,
      sheetType,
    } = this.props;
    const { leftOfScrubMovie, rightOfScrubMovie } = this.state;

    e.stopPropagation();

    if (e.clientY < MENU_HEADER_HEIGHT + containerHeight) {
      const scrubLineValue = e.clientX;
      let scrubFrameNumber;

      if (sheetType === SHEET_TYPE.INTERVAL) {
        scrubFrameNumber = getScrubFrameNumber(
          scrubLineValue,
          keyObject,
          scaleValueObject,
          file.frameCount,
          scrubThumb,
          scrubThumbLeft,
          scrubThumbRight,
          leftOfScrubMovie,
          rightOfScrubMovie,
        );
      } else {
        scrubFrameNumber = getSceneScrubFrameNumber(
          scrubLineValue,
          scaleValueObject,
          scrubThumb,
          scrubScene,
          leftOfScrubMovie,
          rightOfScrubMovie,
        );
      }
      const scrubLineOnTimelineValue = mapRange(
        scrubFrameNumber,
        0,
        file.frameCount,
        0,
        scaleValueObject.containerWidth,
      );

      this.setState({
        scrubLineValue,
        scrubFrameNumber,
        scrubLineOnTimelineValue,
      });
      this.updateOpencvVideoCanvas(scrubFrameNumber);
    } else {
      this.onScrubCancel();
    }
  };

  onScrubClickWithStop = (e: any): void => {
    const { onScrubReturn, scrubWindowTriggerTime } = this.props;
    const { scrubFrameNumber } = this.state;
    e.stopPropagation();
    // for the scrub window the user has to click and drag while keeping the mouse pressed
    // use triggerTime to keep scrub window open if users just click and release the mouse within 1000ms
    const timeSinceClick = Date.now() - scrubWindowTriggerTime;
    if (timeSinceClick > 1000) {
      log.debug(`onScrubReturn, new frameNumber: ${scrubFrameNumber}`);
      onScrubReturn(scrubFrameNumber);
    }
  };

  onScrubCancel = (): void => {
    const { onScrubReturn } = this.props;
    log.debug('Cancel scrubbing');
    onScrubReturn();
  };

  drawNativePreviewFrame(frame: any, frameNumber: number, requestId: number): void {
    if (!frame || (!frame.blob && !frame.base64)) {
      return;
    }

    const image = new Image();
    const objectUrl = frame.blob ? URL.createObjectURL(frame.blob) : undefined;
    image.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (
        requestId !== this.nativeFrameRequestId ||
        frameNumber !== this.nativeLatestFrameNumber ||
        !this.opencvVideoCanvasRef
      ) {
        return;
      }
      const canvas = this.opencvVideoCanvasRef;
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (context) {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
      }
    };
    image.onerror = error => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      log.error('Could not render the native scrub frame:', error);
    };
    image.src = objectUrl || `data:${frame.mimeType || 'image/jpeg'};base64,${frame.base64}`;
  }

  async processNativePreviewQueue(): Promise<void> {
    if (this.nativeFrameDecodeInProgress || this.nativePendingFrameNumber === undefined) {
      return;
    }

    this.nativeFrameDecodeInProgress = true;
    const frameNumber = this.nativePendingFrameNumber;
    const requestId = this.nativeFrameRequestId;
    this.nativePendingFrameNumber = undefined;

    const { file, scaleValueObject } = this.props;
    const { thisTransformObject = TRANSFORMOBJECT_INIT } = this.state;
    const frameSize = Math.min(
      640,
      Math.max(
        1,
        Math.ceil(
          scaleValueObject.aspectRatioInv < 1
            ? scaleValueObject.scrubMovieWidth
            : scaleValueObject.scrubMovieHeight,
        ),
      ),
    );

    try {
      const frame = await platformRuntime.readMediaFrame(file.id, frameNumber, {
        useRatio: file.useRatio,
        frameSize,
        imageFormat: 'jpg',
        jpegQuality: 78,
        preview: true,
        delivery: 'resource',
        transformObject: thisTransformObject,
      });

      if (frame && (frame.blob || frame.base64) && this.nativeLatestFrameNumber !== undefined) {
        this.nativePreviewCache.delete(frameNumber);
        this.nativePreviewCache.set(frameNumber, frame);
        let bytes = 0;
        this.nativePreviewCache.forEach(item => {
          bytes += item.blob ? item.blob.size : item.base64.length * 2;
        });
        while (this.nativePreviewCache.size > 40 || bytes > this.previewBytes) {
          const oldest = this.nativePreviewCache.values().next().value;
          if (!oldest) break;
          bytes -= oldest.blob ? oldest.blob.size : oldest.base64.length * 2;
          this.nativePreviewCache.delete(this.nativePreviewCache.keys().next().value);
        }
        if (
          requestId === this.nativeFrameRequestId &&
          frameNumber === this.nativeLatestFrameNumber
        ) {
          this.drawNativePreviewFrame(frame, frameNumber, requestId);
        }
      }
    } catch (error) {
      if (
        requestId === this.nativeFrameRequestId &&
        frameNumber === this.nativeLatestFrameNumber
      ) {
        log.error('Native scrub frame request failed:', error);
      }
    } finally {
      this.nativeFrameDecodeInProgress = false;
      if (this.nativePendingFrameNumber !== undefined) {
        this.processNativePreviewQueue();
      }
    }
  }

  updateOpencvVideoCanvas(currentFrame: number): void {
    const { file, opencvVideo, scaleValueObject } = this.props;
    const { cropRect, thisTransformObject = TRANSFORMOBJECT_INIT } = this.state;

    if (platformRuntime.kind === 'native') {
      if (currentFrame === this.nativeLatestFrameNumber) {
        return;
      }

      this.nativeLatestFrameNumber = currentFrame;
      this.nativeFrameRequestId += 1;

      const cachedFrame = this.nativePreviewCache.get(currentFrame);
      if (cachedFrame) {
        this.nativePreviewCache.delete(currentFrame);
        this.nativePreviewCache.set(currentFrame, cachedFrame);
        this.nativePendingFrameNumber = undefined;
        this.drawNativePreviewFrame(cachedFrame, currentFrame, this.nativeFrameRequestId);
        return;
      }

      // Keep only the most recent pointer position. Never queue every mouse-move seek.
      this.nativePendingFrameNumber = currentFrame;
      this.processNativePreviewQueue();
      return;
    }

    // OpenCV is not bundled in the native renderer. Keep this legacy path inert
    // unless both the runtime and a video instance are actually available.
    if (!opencv || !opencvVideo) {
      return;
    }

    setPosition(opencvVideo, currentFrame, file.useRatio);
    const mat = opencvVideo.read();

    if (!mat.empty) {
      // optional transformation
      const matTransformed = transformMat(mat, thisTransformObject, cropRect);

      const img = matTransformed.resizeToMax(
        scaleValueObject.aspectRatioInv < 1
          ? parseInt(scaleValueObject.scrubMovieWidth, 10)
          : parseInt(scaleValueObject.scrubMovieHeight, 10),
      );
      const matRGBA = img.channels === 1 ? img.cvtColor(opencv.COLOR_GRAY2RGBA) : img.cvtColor(opencv.COLOR_BGR2RGBA);

      const canvas = this.opencvVideoCanvasRef;
      if (!canvas) {
        return;
      }

      canvas.height = img.rows;
      canvas.width = img.cols;
      const imgData = new ImageData(new Uint8ClampedArray(matRGBA.getData()), img.cols, img.rows);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.putImageData(imgData, 0, 0);
      }
    }
  }

  componentWillUnmount(): void {
    if (this.unsubscribePressure) this.unsubscribePressure();
    this.nativeFrameRequestId += 1;
    this.nativeLatestFrameNumber = undefined;
    this.nativePendingFrameNumber = undefined;
    this.nativePreviewCache.clear();
  }

  render(): React.Node {
    const {
      file,
      keyObject,
      objectUrlObjects,
      scaleValueObject,
      scrubThumb,
      scrubThumbLeft,
      scrubThumbRight,
      settings,
      sheetType,
    } = this.props;

    const {
      leftOfScrubMovie,
      rightOfScrubMovie,
      scrubFrameNumber,
      scrubInfo,
      scrubLineOnTimelineValue,
      scrubLineValue,
      scrubThumbLineValue,
      timeLineCutIn = 0,
      timeLineCutOut = 0,
      timeLineScrubThumb = 0,
    } = this.state;

    let addBefore = false;
    let addAfter = false;

    // only allow add before and add after when interval type
    if (sheetType === SHEET_TYPE.INTERVAL) {
      addBefore = keyObject.shiftKey;
      addAfter = keyObject.altKey;
    }

    return (
      <div
        className={styles.scrubContainerBackground}
        onMouseMove={this.onScrubMouseMoveWithStop}
        onMouseUp={this.onScrubClickWithStop}
        // onClick={this.onScrubClickWithStop}
      >
        <div className={styles.scrubInfo}>
          {addBefore && 'ADD BEFORE'}
          {addAfter && 'ADD AFTER'}
          {!addBefore && !addAfter && 'CHANGE TO'}
        </div>
        <div
          className={styles.scrubContainer}
          style={{
            height: scaleValueObject.scrubContainerHeight,
            width: scaleValueObject.scrubContainerWidth,
          }}
        >
          <div
            className={styles.scrubInnerContainer}
            style={{
              width: scaleValueObject.scrubInnerContainerWidth,
            }}
          >
            <span
              className={styles.scrubThumbLeft}
              style={{
                backgroundImage: `url(${
                  addAfter
                    ? objectUrlObjects[scrubThumb.frameId]
                    : objectUrlObjects[scrubThumbLeft.frameId] || transparent
                })`,
                height: scaleValueObject.scrubInOutMovieHeight,
                width: scaleValueObject.scrubInOutMovieWidth,
                margin: settings.defaultScrubWindowMargin,
              }}
            />
            {/* keyObject.ctrlKey &&
              <div
                style={{
                  content: '',
                  zIndex: 1,
                  backgroundImage: `url(${objectUrlObjects[scrubThumb.frameId]})`,
                  backgroundSize: 'cover',
                  opacity: '0.4',
                  position: 'absolute',
                  height: scaleValueObject.scrubMovieHeight,
                  width: scaleValueObject.scrubMovieWidth,
                  margin: settings.defaultScrubWindowMargin,
                  top: 0,
                  left: scaleValueObject.scrubInOutMovieWidth,
                }}
              />
            */}
            <span
              className={styles.scrubThumb}
              style={{
                height: scaleValueObject.scrubMovieHeight,
                width: scaleValueObject.scrubMovieWidth,
              }}
            >
              <canvas
                ref={el => {
                  this.opencvVideoCanvasRef = el;
                }}
              />
            </span>
            <span
              className={styles.scrubThumbRight}
              style={{
                backgroundImage: `url(${
                  addBefore
                    ? objectUrlObjects[scrubThumb.frameId]
                    : objectUrlObjects[scrubThumbRight.frameId] || transparent
                })`,
                height: scaleValueObject.scrubInOutMovieHeight,
                width: scaleValueObject.scrubInOutMovieWidth,
                margin: settings.defaultScrubWindowMargin,
              }}
            />
          </div>
          <span
            id="currentTimeDisplay"
            className={styles.frameNumberOrTimeCode}
            style={{
              left: `${scrubLineValue}px`,
            }}
          >
            {getThumbInfoValue(scrubInfo, scrubFrameNumber, file.fps)}
          </span>
          <div
            className={styles.scrubLine}
            style={{
              left: `${scrubLineValue}px`,
            }}
          />
          <span
            className={styles.scrubThumbframeNumberOrTimeCode}
            style={{
              left: `${leftOfScrubMovie}px`,
            }}
          >
            {getThumbInfoValue(scrubInfo, addAfter ? scrubThumb.frameNumber : scrubThumbLeft.frameNumber, file.fps)}
          </span>
          {!addBefore && !addAfter && (
            <span
              className={styles.scrubThumbframeNumberOrTimeCode}
              style={{
                left: `${scrubThumbLineValue}px`,
              }}
            >
              {getThumbInfoValue(scrubInfo, scrubThumb.frameNumber, file.fps)}
            </span>
          )}
          <span
            className={styles.scrubThumbframeNumberOrTimeCode}
            style={{
              left: `${rightOfScrubMovie}px`,
            }}
          >
            {getThumbInfoValue(scrubInfo, addBefore ? scrubThumb.frameNumber : scrubThumbRight.frameNumber, file.fps)}
          </span>
          <div
            className={styles.scrubThumbLine}
            style={{
              left: `${scrubThumbLineValue}px`,
            }}
          />
          <div id="timeLine" className={`${styles.timelineWrapper}`}>
            <div
              className={`${styles.timelinePlayhead}`}
              style={{
                left: `${scrubLineOnTimelineValue}px`,
              }}
            />
            <div
              className={`${styles.timelineScrubThumb}`}
              style={{
                left: `${timeLineScrubThumb}px`,
              }}
            />
            <div
              className={`${styles.timelineCut}`}
              style={{
                left: timeLineCutIn,
                width: timeLineCutOut - timeLineCutIn,
              }}
            />
          </div>
        </div>
        {/* <div
          className={`${styles.scrubDescription} ${styles.textButton}`}
          style={{
            height: `${MENU_HEADER_HEIGHT}px`,
          }}
        >
          {addAfter ? 'Add after' : (addBefore ? 'Add before' : 'Change')}
        </div> */}
        <Popup
          trigger={
            <div
              className={styles.scrubCancelBar}
              onMouseOver={this.onScrubCancel}
              style={{
                height: `${MENU_FOOTER_HEIGHT}px`,
              }}
            >
              Cancel
            </div>
          }
          open
          basic
          inverted
          wide
          position="top left"
          offset="-50%, 8px"
          className={stylesPop.popup}
          content={
            sheetType === SHEET_TYPE.INTERVAL ? (
              <span>
                Choose frame: drag left and right
                <br />
                Allow dragging over whole movie: <mark>CTRL</mark>
                <br />
                Add new thumb before: <mark>SHIFT</mark>
                <br />
                Add new thumb after: <mark>ALT</mark>
                <br />
                Confirm frame: click/release mouse
                <br />
                Cancel: Move mouse over cancel zone
              </span>
            ) : (
              <span>
                Choose frame: drag left and right
                <br />
                Confirm frame: click/release mouse
                <br />
                Cancel: Move mouse over cancel zone
              </span>
            )
          }
        />
      </div>
    );
  }
}

Scrub.propTypes = {
  file: PropTypes.shape({
    id: PropTypes.string,
    frameCount: PropTypes.number,
    width: PropTypes.number,
    height: PropTypes.number,
    columnCount: PropTypes.number,
    path: PropTypes.string,
    useRatio: PropTypes.bool,
  }),
  keyObject: PropTypes.object.isRequired,
  scaleValueObject: PropTypes.object.isRequired,
  settings: PropTypes.object.isRequired,
  objectUrlObjects: PropTypes.object.isRequired,
  containerHeight: PropTypes.number.isRequired,
  containerWidth: PropTypes.number.isRequired,
  scrubThumb: PropTypes.object.isRequired,
  scrubThumbLeft: PropTypes.object.isRequired,
  scrubThumbRight: PropTypes.object.isRequired,
  opencvVideo: PropTypes.object,
};

export default Scrub;
