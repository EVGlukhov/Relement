import {
  createElement,
  startTransition,
  useState,
} from "@jgluhov/relement";

function Counter() {
  const [count, setCount] = useState(0);

  startTransition(() => {
    setCount((previous) => previous + 1);
  });

  return (
    <button onClick={() => setCount((previous) => previous + 1)}>
      {count}
    </button>
  );
}

const manualElement = createElement("div", null, "created without JSX");

void Counter;
void manualElement;
