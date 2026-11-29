export function sameDependencies(
  previous: readonly unknown[],
  next: readonly unknown[],
): boolean {
  return (
    previous.length === next.length &&
    next.every((value, index) => Object.is(value, previous[index]))
  );
}
