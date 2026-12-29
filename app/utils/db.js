import Dexie from 'dexie';
import log from './logger';
// import FileObject from './fileObject';

// Force debug mode to get async stacks from exceptions.
if (process.env.NODE_ENV === 'production') {
  Dexie.debug = false;
} else {
  Dexie.debug = true; // In production, set to false to increase performance a little.
}
const imageDB = new Dexie('ImageDatabase');
imageDB.version(1).stores({
  frameList: '&frameId, fileId, frameNumber, [fileId+frameNumber]',
  // fileScanList: '&fileId',
});

function FileObject(content) {
  Object.assign(this, content);
}

imageDB.frameList.mapToClass(FileObject);

FileObject.prototype.objectUrl = '';

FileObject.prototype.getObjectUrl2 = function getObjectUrl2() {
  const objectUrl = window.URL.createObjectURL(this.data);
  return objectUrl;
};

FileObject.prototype.getObjectUrl = function getObjectUrl() {
  if (this.objectUrl !== '' && !this.disposed) {
    return this.objectUrl;
  }
  if (!this.disposed) {
    this.objectUrl = window.URL.createObjectURL(this.data);
    return this.objectUrl;
  }
  log.warn('File disposed!');
  throw 'File disposed!';
};

FileObject.prototype.revokeObjectURL = function revokeObjectURL() {
  URL.revokeObjectURL(this.objectUrl);
  this.objectUrl = '';
};

FileObject.prototype.disposed = false;

FileObject.prototype.disposeData = function disposeData() {
  URL.revokeObjectURL(this.objectUrl);
  this.objectUrl = '';
  this.data = null;
  this.disposed = true;
};

export default imageDB;
