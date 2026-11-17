/**
 * Starts a horizontal drag-to-resize gesture from a mousedown event.
 *
 * @param {MouseEvent} e            the mousedown event on the resize handle
 * @param {object}     opts
 * @param {number}     opts.startValue  current width
 * @param {number}     opts.min
 * @param {number}     opts.max
 * @param {1|-1}       [opts.direction=1]  1: dragging right grows; -1: dragging left grows
 * @param {(width: number) => void} opts.onChange
 */
export function startHorizontalResize(e, { startValue, min, max, direction = 1, onChange }) {
  e.preventDefault();
  const startX = e.clientX;
  const handleMouseMove = (moveEvent) => {
    const delta = (moveEvent.clientX - startX) * direction;
    onChange(Math.max(min, Math.min(max, startValue + delta)));
  };
  const handleMouseUp = () => {
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
  };
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);
}
