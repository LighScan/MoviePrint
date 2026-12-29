/* eslint no-param-reassign: ["error"] */
/* eslint no-nested-ternary: "off" */

// @flow
import React from 'react';
import PropTypes from 'prop-types';

import { Popup } from 'semantic-ui-react';
import { SHEET_TYPE, VIEW } from '../utils/constants';
import styles from './ThumbGrid.css';
import stylesPop from './Popup.css';
import AllFaces from './AllFaces';

import transparent from '../img/Thumb_TRANSPARENT.png';

type ThumbProps = {
  [string]: any,
};

type DragHandleProps = {
  width: number,
  height: number,
  thumbId?: string | number,
  handleRef?: any,
};

const DragHandle = React.memo<DragHandleProps>(({ width, height, thumbId, handleRef }: DragHandleProps): React.Node => (
  <Popup
    trigger={
      <button
        ref={handleRef}
        type="button"
        data-tid={`thumbDragHandleBtn_${String(thumbId)}`}
        className={`${styles.dragHandleButton}`}
        style={{ width, height: Math.floor(height) }}
      >
        <img src={transparent} style={{ width, height: Math.floor(height) }} alt="" />
      </button>
    }
    mouseEnterDelay={2000}
    on={['hover']}
    pinned
    offset="-50%r, -50%r"
    position="top right"
    basic
    className={stylesPop.popupSmall}
    content="Drag thumb"
  />
));

const Thumb: React$ComponentType<ThumbProps> = React.memo(
  ({
    base64,
    borderRadius,
    color,
    controllersAreVisible = false,
    defaultShowFaceRect,
    dim,
    facesArray,
    frameinfoColor,
    frameinfoMargin,
    frameinfoPosition,
    frameninfoBackgroundColor,
    hidden = false,
    index,
    indexForId,
    inputRefThumb,
    sortableRef,
    sortableHandleRef,
    isDragging,
    isExpanded,
    keyObject = {},
    margin,
    onOver = null,
    onSelect = null,
    onThumbDoubleClick,
    selected = false,
    sheetType,
    thumbCSSTranslate,
    thumbHeight,
    thumbId,
    thumbImageObjectUrl,
    thumbInfoValue,
    thumbWidth,
    transparentThumb,
    ageFilterEnabled,
    uniqueFilterEnabled,
    faceCountFilterEnabled,
    faceOccurrenceFilterEnabled,
    sizeFilterEnabled,
    genderFilterEnabled,
    view,
  }: ThumbProps): React.Node => {
    function onThumbDoubleClickWithStop(e: React.SyntheticEvent<HTMLElement>) {
      e.stopPropagation();
      if (controllersAreVisible) {
        if (view === VIEW.PLAYERVIEW) {
          onSelect();
        } else {
          onThumbDoubleClick();
        }
      }
    }

    function onSelectWithStop(e: React.SyntheticEvent<HTMLElement>) {
      e.stopPropagation();
      if (controllersAreVisible) {
        onSelect();
      }
    }

    function onOverWithStop(e: React.SyntheticEvent<HTMLElement>) {
      // e.stopPropagation();
      // check if function is not null (passed from thumbgrid)
      if (onOver) {
        onOver(e);
      }
    }

    function onOutWithStop(e: React.SyntheticEvent<HTMLElement>) {
      e.stopPropagation();
      // check if function is not null (passed from thumbgrid)
      // if (onOut) {
      //   onOut(e);
      // }
    }

    return (
      <div
        ref={(element: HTMLDivElement | null) => {
          if (inputRefThumb && typeof inputRefThumb === 'object') inputRefThumb.current = element;
          if (sortableRef) sortableRef(element);
        }}
        role="button"
        tabIndex={index}
        onMouseEnter={onOverWithStop}
        onMouseLeave={onOutWithStop}
        onFocus={onOverWithStop}
        onBlur={onOutWithStop}
        onClick={onSelectWithStop}
        onKeyPress={onSelectWithStop}
        onDoubleClick={onThumbDoubleClickWithStop}
        id={`thumb${indexForId}`}
        className={`${styles.gridItem} ${
          view === VIEW.PLAYERVIEW && selected && !(keyObject.altKey || keyObject.shiftKey)
            ? styles.gridItemSelected
            : ''
        } ${isDragging ? styles.whileDragging : ''}`}
        width={`${thumbWidth}px`}
        height={`${thumbHeight}px`}
        style={{
          // width: thumbWidth,
          margin,
          outlineWidth: margin,
          borderRadius: `${selected && view === VIEW.PLAYERVIEW ? 0 : Math.ceil(borderRadius)}px`, // Math.ceil so the edge is not visible underneath the image
          backgroundColor:
            transparentThumb || thumbImageObjectUrl === undefined || thumbImageObjectUrl === 'blob:file:///fakeURL'
              ? color
              : undefined,
        }}
      >
        <img
          data-tid={`thumbImg_${thumbId}`}
          src={
            transparentThumb
              ? transparent
              : thumbImageObjectUrl !== undefined
              ? thumbImageObjectUrl
              : base64 !== undefined
              ? `data:image/jpeg;base64,${base64}`
              : transparent
          }
          id={`thumbImage${indexForId}`}
          className={`${styles.image} ${dim ? styles.dim : ''}`}
          alt=""
          width={`${thumbWidth}px`}
          height={`${thumbHeight}px`}
          style={{
            filter: `${controllersAreVisible ? 'brightness(80%)' : ''}`,
            opacity: hidden ? '0.2' : facesArray !== undefined && defaultShowFaceRect ? '0.7' : '1.0',
            borderRadius: `${selected && view === VIEW.PLAYERVIEW ? 0 : borderRadius}px`,
          }}
        />
        {facesArray !== undefined && !controllersAreVisible && defaultShowFaceRect && (
          <AllFaces
            facesArray={facesArray}
            thumbWidth={thumbWidth}
            thumbHeight={thumbHeight}
            ageFilterEnabled={ageFilterEnabled}
            uniqueFilterEnabled={uniqueFilterEnabled}
            faceCountFilterEnabled={faceCountFilterEnabled}
            faceOccurrenceFilterEnabled={faceOccurrenceFilterEnabled}
            sizeFilterEnabled={sizeFilterEnabled}
            genderFilterEnabled={genderFilterEnabled}
            isExpanded={isExpanded}
          />
        )}
        {thumbInfoValue !== undefined && (
          <div
            data-tid={`thumbInfoText_${thumbId}`}
            className={`${styles.frameinfo} ${styles[frameinfoPosition]}`}
            style={{
              margin: frameinfoMargin,
              transform: thumbCSSTranslate,
              backgroundColor: frameninfoBackgroundColor,
              color: frameinfoColor,
            }}
          >
            {thumbInfoValue}
          </div>
        )}
        <div
          style={{
            display: controllersAreVisible ? 'block' : 'none',
          }}
        >
          {sheetType !== SHEET_TYPE.SCENES && (
            <DragHandle
              width={thumbWidth - 1} // shrink it to prevent rounding issues
              height={thumbHeight - 1}
              thumbId={thumbId}
              handleRef={sortableHandleRef}
            />
          )}
        </div>
      </div>
    );
  },
);

Thumb.propTypes = {
  borderRadius: PropTypes.number.isRequired,
  color: PropTypes.string.isRequired,
  controllersAreVisible: PropTypes.bool,
  dim: PropTypes.object,
  hidden: PropTypes.bool,
  inputRefThumb: PropTypes.object,
  keyObject: PropTypes.object,
  margin: PropTypes.string.isRequired,
  onOver: PropTypes.func,
  onSelect: PropTypes.func,
  onThumbDoubleClick: PropTypes.func,
  selected: PropTypes.bool,
  sheetType: PropTypes.string.isRequired,
  index: PropTypes.number,
  indexForId: PropTypes.number,
  thumbImageObjectUrl: PropTypes.string,
  thumbInfoValue: PropTypes.string,
  thumbWidth: PropTypes.number.isRequired,
};

export default Thumb;
