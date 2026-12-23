import { expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const backend = vi.hoisted(() => ({ searches: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => {
  const rows = [{ id: "1", title: "Why Your First Salary Disappears", niche: "Money", style: null, favorite: true, created_at: "2026-01-01T00:00:00Z" }];
  const query: Record<string, unknown> = {};
  for (const method of ["select", "order"]) query[method] = () => query;
  query.ilike = (_column: string, pattern: string) => { backend.searches.push(pattern); return query; };
  query.range = async () => ({ data: rows, error: null, count: rows.length });
  return { supabase: { from: () => query } };
});
import TitleField from "@/components/social/TitleField";

function Field() {
  const [value, setValue] = useState("");
  return <QueryClientProvider client={new QueryClient()}><MemoryRouter><TitleField label="Title" value={value} onChange={setValue} /></MemoryRouter></QueryClientProvider>;
}

it("fills a title field from a searched saved title", async () => {
  render(<Field />);
  fireEvent.click(screen.getByRole("button", { name: "Choose from saved titles" }));
  fireEvent.change(screen.getByLabelText("Search saved titles"), { target: { value: "salary" } });
  fireEvent.click(await screen.findByRole("button", { name: /Why Your First Salary Disappears/ }));
  expect(screen.getByLabelText("Title")).toHaveValue("Why Your First Salary Disappears");
  expect(backend.searches).toContain("%salary%");
});
