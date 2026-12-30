import React from 'react';
import PropTypes from 'prop-types';

import movieprint from '../img/MoviePrint-icon.png';
import { DEFAULT_MIN_MOVIEPRINTWIDTH_MARGIN } from '../utils/constants';
import styles from './ThumbGrid.css';

const ThumbGridHeader = ({
  filePath,
  fileName,
  fileDetails,
  showPathInHeader,
  showDetailsInHeader,
  showTimelineInHeader,
  headerHeight,
  logoHeight,
  thumbMargin,
  inPointPositionOnTimeline,
  cutWidthOnTimeLine,
  allFrameNumbersInPercentArray,
  isViewForPrinting,
}) => {
  // Scale with the sheet, never with the number of wrapped title lines.
  const textSize = logoHeight * 0.25;
  const iconSize = logoHeight * 1.15;
  const timelineHeight = textSize * 1.2;

  return (
    <div
      data-tid="thumbGridHeaderDiv"
      className={styles.gridHeader}
      style={{
        minHeight: headerHeight,
        padding: `${textSize * 0.6}px ${textSize}px`,
        marginBottom: thumbMargin,
        marginLeft: thumbMargin,
        marginRight: thumbMargin * 2 + (isViewForPrinting ? 0 : DEFAULT_MIN_MOVIEPRINTWIDTH_MARGIN),
      }}
    >
      <div className={styles.gridHeaderImageAndText}>
        <div className={styles.gridHeaderBrand} style={{ fontSize: textSize * 1.2 }}>
          <span data-tid="gridHeaderBrandText">MOVIEPRINT</span>
          <img
            data-tid="gridHeaderImg"
            className={styles.gridHeaderImage}
            src={movieprint}
            alt=""
            style={{ width: iconSize, height: iconSize }}
          />
        </div>
        <div className={styles.gridHeaderText} style={{ fontSize: textSize }}>
          <div data-tid="movieTitleText" className={styles.gridHeaderTextName}>
            {fileName}
          </div>
          {showPathInHeader && (
            <div data-tid="filePathText">
              {filePath !== '' && `${filePath.slice(0, filePath.lastIndexOf('/'))}/`}
            </div>
          )}
          {showDetailsInHeader && <div data-tid="fileDetailsText">{fileDetails}</div>}
        </div>
      </div>
      {showTimelineInHeader && (
        <div
          data-tid="timelineWrapperDiv"
          className={styles.timelineWrapper}
          style={{ height: timelineHeight, marginTop: textSize * 0.4 }}
        >
          <div
            className={styles.timelineCut}
            style={{ left: `${inPointPositionOnTimeline}%`, width: `${cutWidthOnTimeLine}%` }}
          />
          {allFrameNumbersInPercentArray.map(frameInPercent => (
            <div
              key={frameInPercent}
              className={styles.timelineThumbIndicator}
              style={{ left: `${frameInPercent}%`, height: timelineHeight }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

ThumbGridHeader.propTypes = {
  filePath: PropTypes.string.isRequired,
  fileName: PropTypes.string.isRequired,
  fileDetails: PropTypes.string.isRequired,
  showPathInHeader: PropTypes.bool,
  showDetailsInHeader: PropTypes.bool,
  showTimelineInHeader: PropTypes.bool,
  headerHeight: PropTypes.number.isRequired,
  logoHeight: PropTypes.number.isRequired,
  thumbMargin: PropTypes.number.isRequired,
  inPointPositionOnTimeline: PropTypes.number,
  cutWidthOnTimeLine: PropTypes.number,
  allFrameNumbersInPercentArray: PropTypes.arrayOf(PropTypes.number),
  isViewForPrinting: PropTypes.bool,
};

export default ThumbGridHeader;
