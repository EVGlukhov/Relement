import type { FunctionComponent, VNodeChild } from "./vdom.js";

export type MemoPropsComparator<Props extends object> = (
  previousProps: Readonly<Props>,
  nextProps: Readonly<Props>,
) => boolean;

export type MemoOptions = {
  arePropsEqual?: (
    previousProps: Readonly<Record<string, unknown>>,
    nextProps: Readonly<Record<string, unknown>>,
  ) => boolean;
};

const memoOptionsByComponent = new WeakMap<FunctionComponent, MemoOptions>();

export function getMemoOptions(
  component: FunctionComponent,
): MemoOptions | undefined {
  return memoOptionsByComponent.get(component);
}

export function shallowEqualProps(
  previousProps: Readonly<Record<string, unknown>>,
  nextProps: Readonly<Record<string, unknown>>,
): boolean {
  const previousKeys = Object.keys(previousProps);
  const nextKeys = Object.keys(nextProps);

  if (previousKeys.length !== nextKeys.length) return false;

  return previousKeys.every(
    (key) =>
      Object.hasOwn(nextProps, key) &&
      Object.is(previousProps[key], nextProps[key]),
  );
}

export function memo<Props extends object>(
  component: (props: Props) => VNodeChild,
  arePropsEqual?: MemoPropsComparator<Props>,
): (props: Props) => VNodeChild {
  const MemoizedComponent = (props: Props): VNodeChild => component(props);

  memoOptionsByComponent.set(MemoizedComponent, {
    arePropsEqual: arePropsEqual
      ? (previousProps, nextProps) =>
          arePropsEqual(
            previousProps as Readonly<Props>,
            nextProps as Readonly<Props>,
          )
      : undefined,
  });

  return MemoizedComponent;
}
