// ThumbGrid.css uses a 10px base font. Keep small previews legible without
// changing the proportional label size on the printed sheet.
const thumbnailLabelScale = (height, ratio, size, isViewForPrinting) => {
  const scale = (height * ratio * size) / 100;
  return isViewForPrinting ? scale : Math.max(1, scale);
};

export default thumbnailLabelScale;
