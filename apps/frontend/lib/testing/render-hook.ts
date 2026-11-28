import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

import type { JSXElementConstructor, ReactNode } from "react";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

interface RenderHookOptions {
  wrapper?: JSXElementConstructor<{ children: ReactNode }>;
}

/**
 * Renders a hook in a test component, like Testing Library's `renderHook`.
 *
 * `renders` holds the value from every render, in order, and `result.current` the latest one.
 */
export function renderHook<T>(
  hook: () => T,
  { wrapper }: RenderHookOptions = {},
) {
  const renders: T[] = [];
  const latest: { render?: { value: T } } = {};

  function Probe() {
    const value = hook();

    renders.push(value);

    latest.render = { value };

    return null;
  }

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  const root = createRoot(document.createElement("div"));
  const probe = createElement(Probe);

  act(() => {
    root.render(wrapper ? createElement(wrapper, null, probe) : probe);
  });

  return {
    renders,
    result: {
      get current() {
        if (!latest.render) {
          throw new Error("The hook hasn't rendered yet");
        }

        return latest.render.value;
      },
    },
    unmount: () => {
      act(() => {
        root.unmount();
      });
    },
  };
}
