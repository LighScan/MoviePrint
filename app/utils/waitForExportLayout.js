// WebKit suspends animation frames when a window is covered or minimized.
// Images have already loaded, so a layout read can flush pending style changes.
const waitForExportLayout = (node, view = window) => new Promise(resolve => {
  let frame;
  const finish = () => {
    view.clearTimeout(timeout);
    view.cancelAnimationFrame(frame);
    node.getBoundingClientRect();
    resolve();
  };
  const timeout = view.setTimeout(finish, 250);
  frame = view.requestAnimationFrame(() => {
    frame = view.requestAnimationFrame(finish);
  });
});

export default waitForExportLayout;
