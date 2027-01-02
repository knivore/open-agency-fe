// Client navigation does not fire beforeunload. Ask the current page and any
// same-origin Voice windows about pending work before discarding their views.
export function confirmPageExit(frames?: HTMLIFrameElement[]) {
  const guarded = (target: Window) => {
    const event = target.document.createEvent('Event');
    event.initEvent('beforeunload', false, true);
    return !target.dispatchEvent(event);
  };
  const windows =
    frames ??
    Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe[data-assistant-focused]'));
  const hasChanges =
    (!frames && guarded(window)) ||
    windows.some((frame) => {
      const child = frame.contentDocument?.defaultView;
      return child && (guarded(child) || frame.dataset.edited === 'true');
    });
  return !hasChanges || window.confirm('Leave this page and discard unsaved changes?');
}
