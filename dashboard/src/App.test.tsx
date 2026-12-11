import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "./App";

const row = (device_id: string, report_date: string, received: number, pct: string, gap: string | null) => ({
  device_id,
  report_date,
  expected_readings: 17280,
  received_readings: received,
  completeness_pct: pct,
  flagged_readings: 0,
  anomaly_count: 4,
  longest_gap_minutes: gap,
});

const ROWS = [
  row("dbt-sim-001", "2026-12-10", 17280, "100.00", "0.08"),
  row("dbt-sim-002", "2026-12-10", 15120, "87.50", "180.08"),
  row("old-sensor", "2026-12-10", 0, "0.00", null),
];

function mockFetch(response: Response) {
  const fetchMock = vi.fn(async () => response.clone());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("lists the most urgent device first and hides silent devices by default", async () => {
    mockFetch(new Response(JSON.stringify(ROWS), { status: 200 }));
    render(<App />);

    const table = await screen.findByRole("table", { name: "Devices" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("button")[0]?.textContent)).toEqual([
      "dbt-sim-002",
      "dbt-sim-001",
    ]);
    expect(within(rows[0]!).getByText("Critical")).toBeTruthy();
    expect(screen.getByText(/1 hidden/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("dbt-sim-002");
  });

  it("shows silent devices when the filter is cleared", async () => {
    mockFetch(new Response(JSON.stringify(ROWS), { status: 200 }));
    render(<App />);

    fireEvent.click(await screen.findByRole("checkbox"));

    expect(screen.getByRole("button", { name: "old-sensor" })).toBeTruthy();
  });

  it("asks the API for the selected range", async () => {
    const fetchMock = mockFetch(new Response(JSON.stringify(ROWS), { status: 200 }));
    render(<App />);
    await screen.findByRole("table", { name: "Devices" });

    fireEvent.click(screen.getByRole("radio", { name: "Last 30 days" }));

    await screen.findByRole("table", { name: "Devices" });
    expect(fetchMock).toHaveBeenLastCalledWith("/analytics/device-health?days=30", expect.anything());
  });

  it("shows the API's message when the marts are not built", async () => {
    mockFetch(
      new Response(JSON.stringify({ detail: "Analytics models are not built yet" }), { status: 503 }),
    );
    render(<App />);

    expect((await screen.findByRole("alert")).textContent).toContain("not built yet (HTTP 503)");
  });
});
