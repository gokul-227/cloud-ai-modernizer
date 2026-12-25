import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { auditKeys } from "@/lib/organization";
import Audit from "./audit/page";
import Members from "./members/page";
import Reviews from "./reviews/page";
import { ReportExport } from "@/components/review/ReportExport";

function render(client: QueryClient, page: React.ReactNode) {
  return renderToStaticMarkup(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

it("shows tenant audit filters and an empty log", () => {
  const client = new QueryClient();
  client.setQueryData(auditKeys.events(""), { pages: [{ items: [], next_cursor: null }], pageParams: [0] });
  const html = render(client, <Audit />);
  expect(html).toContain("Filter by actor ID");
  expect(html).toContain("Filter by resource type");
  expect(html).toContain("No events");
});

it("renders roles from the permission catalogue and empty membership lists", () => {
  const client = new QueryClient();
  client.setQueryData(["members"], []);
  client.setQueryData(["roles"], []);
  client.setQueryData(["invitations"], { items: [] });
  client.setQueryData(["permissions"], ["members:read"]);
  const html = render(client, <Members />);
  expect(html).toContain("No members");
  expect(html).toContain("No roles");
  expect(html).toContain("members:read");
  expect(html).toContain("Create role");
});

it("shows failed review and share queries without reporting an empty result", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  for (const queryKey of [["reviews", "list", "limit=50", "pages"], ["reviews", "summary"], ["review-shares", "test"]]) {
    await client.prefetchQuery({ queryKey, retry: false, queryFn: async () => {
      throw new ApiError(403, "forbidden", "Access denied");
    } });
  }
  const html = render(client, <Reviews />);
  expect(html).toContain("Access denied");
  expect(html).not.toContain("No reviews yet");
  const links = render(client, <ReportExport reviewId="test" />);
  expect(links).toContain("Access denied");
  expect(links).not.toContain("No shared links yet");
  expect(links).toContain("Save as PDF"); // ASM-F-108: print-to-PDF guidance next to the downloads
});
