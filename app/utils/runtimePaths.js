export const resolveRuntimePaths = ({ nativePaths, getPath }) => {
  if (
    nativePaths &&
    typeof nativePaths.desktop === 'string' &&
    nativePaths.desktop.length > 0 &&
    typeof nativePaths.userData === 'string' &&
    nativePaths.userData.length > 0
  ) {
    return Object.freeze({
      desktop: nativePaths.desktop,
      userData: nativePaths.userData,
      source: 'native',
    });
  }

  if (typeof getPath === 'function') {
    const desktop = getPath('desktop');
    const userData = getPath('userData');
    if (typeof desktop === 'string' && desktop.length > 0 && typeof userData === 'string' && userData.length > 0) {
      return Object.freeze({ desktop, userData, source: 'electron' });
    }
  }

  throw new Error('MoviePrint could not resolve its Desktop and application data directories.');
};
