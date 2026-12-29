import React, { forwardRef, useImperativeHandle } from 'react';
import { useDropzone } from 'react-dropzone';

const MoviePrintDropzone = forwardRef((props, ref) => {
  const {
    accept,
    noClick = false,
    noKeyboard = false,
    style,
    onDrop,
    onDragEnter,
    onDragLeave,
    className = '',
    acceptClassName = '',
    rejectClassName = '',
    children,
  } = props;

  const {
    getRootProps,
    getInputProps,
    isDragAccept,
    isDragReject,
    open,
  } = useDropzone({
    accept,
    noClick,
    noKeyboard,
    onDrop,
    onDragEnter,
    onDragLeave,
  });

  // Preserve the imperative ref contract previously exposed by <Dropzone>.
  useImperativeHandle(ref, () => ({ open }), [open]);

  const getMoviePrintRootProps = extraProps => {
    const rootClassName = [
      className,
      isDragAccept ? acceptClassName : '',
      isDragReject ? rejectClassName : '',
      extraProps?.className || '',
    ].filter(Boolean).join(' ');

    return getRootProps({
      ...extraProps,
      className: rootClassName,
      style: { ...style, ...extraProps?.style },
    });
  };

  if (typeof children !== 'function') {
    throw new TypeError('MoviePrintDropzone expects a render-prop child function.');
  }

  return children({
    getRootProps: getMoviePrintRootProps,
    getInputProps,
    isDragAccept,
    isDragReject,
  });
});

MoviePrintDropzone.displayName = 'MoviePrintDropzone';

export default MoviePrintDropzone;
