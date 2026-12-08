import { expect } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { LiveDataRegion } from "./live-data-region.tsx";

const meta = preview.meta({
  title: "Pages / Queues / Components / LiveDataRegion",
  component: LiveDataRegion,
  args: {
    locale: "en-GB",
    status: {
      connectionStatus: "connected",
      reconnectAttempts: 0,
      maxReconnectAttempts: 5,
      lastUpdatedAt: "2026-11-26T13:52:00.000Z",
    },
    children: <p>14 jobs waiting</p>,
  },
});

export const Connected = meta.story();

Connected.test("Shows no caption", async ({ canvas }) => {
  await expect(canvas.getByText("14 jobs waiting")).toBeInTheDocument();
  await expect(
    canvas.queryByText(/Showing data from/u),
  ).not.toBeInTheDocument();
});

export const Disconnected = meta.story({
  args: {
    status: {
      connectionStatus: "disconnected",
      reconnectAttempts: 5,
      maxReconnectAttempts: 5,
      lastUpdatedAt: "2026-11-26T13:52:00.000Z",
    },
  },
});

Disconnected.test("Explains that the data is stale", async ({ canvas }) => {
  const caption = canvas.getByText(/^Showing data from/u);

  await expect(canvas.getByRole("status")).toBe(caption);
  await canvas.findByText(/^\d{2}:\d{2}$/u);
  await expect(caption.textContent).toMatch(
    /^Showing data from \d{2}:\d{2}\. Actions are off until Riven reconnects\.$/u,
  );
  await expect(caption.querySelector("time")).toHaveAttribute(
    "datetime",
    "2026-11-26T13:52:00.000Z",
  );
});

export const Dimmed = meta.story({ args: { isDimmed: true } });

Dimmed.test("Dims the data without the stale caption", async ({ canvas }) => {
  await expect(canvas.getByText("14 jobs waiting").parentElement).toHaveClass(
    "opacity-45",
  );
  await expect(
    canvas.queryByText(/Showing data from/u),
  ).not.toBeInTheDocument();
});
