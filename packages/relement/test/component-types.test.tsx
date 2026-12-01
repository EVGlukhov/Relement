import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "../src/jsx/jsx.js";
import { memo } from "../src/index.js";

test("type-checks props passed to function components with createElement", () => {
  function TypedLabel({ text }: { text: string }) {
    return <span>{text}</span>;
  }

  createElement(TypedLabel, { text: "Hello" });

  // @ts-expect-error text must be a string
  createElement(TypedLabel, { text: 123 });

  // @ts-expect-error text is required
  createElement(TypedLabel, {});

  // @ts-expect-error required text cannot be omitted
  createElement(TypedLabel, null);
});

test("type-checks function component props in JSX", () => {
  function TypedLabel({ text }: { text: string }) {
    return <span>{text}</span>;
  }

  const MemoizedLabel = memo(TypedLabel);

  const memoizedLabel = <MemoizedLabel text="Hello" />;
  const keyedMemoizedLabel = <MemoizedLabel key="label" text="Hello" />;

  // @ts-expect-error text must be a string
  const invalidMemoizedLabel = <MemoizedLabel text={123} />;

  // @ts-expect-error text is required
  const missingMemoizedLabel = <MemoizedLabel />;

  function TypedPanel({ children }: { children: string }) {
    return <div>{children}</div>;
  }

  const label = <TypedLabel text="Hello" />;
  const keyedLabel = <TypedLabel key="label" text="Hello" />;
  const panel = <TypedPanel>Content</TypedPanel>;

  // @ts-expect-error text must be a string
  const invalidText = <TypedLabel text={123} />;

  // @ts-expect-error text is required
  const missingText = <TypedLabel />;

  // @ts-expect-error children must be a string
  const invalidChildren = <TypedPanel>{123}</TypedPanel>;

  // @ts-expect-error children are required
  const missingChildren = <TypedPanel />;

  assert.ok(label);
  assert.ok(keyedLabel);
  assert.ok(panel);
  assert.ok(invalidText);
  assert.ok(missingText);
  assert.ok(invalidChildren);
  assert.ok(missingChildren);
  assert.ok(memoizedLabel);
  assert.ok(keyedMemoizedLabel);
  assert.ok(invalidMemoizedLabel);
  assert.ok(missingMemoizedLabel);
});
