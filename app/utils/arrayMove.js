export default function arrayMove(array, fromIndex, toIndex) {
  if (!Array.isArray(array)) throw new TypeError('arrayMove expects an array.');
  const next = array.slice();
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) ||
      fromIndex < 0 || toIndex < 0 ||
      fromIndex >= next.length || toIndex >= next.length ||
      fromIndex === toIndex) return next;
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}
