export const resolveRuntimePaths = ({ nativePaths }) => {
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

  throw new Error('MoviePrint could not resolve its Desktop and application data directories.');
};
