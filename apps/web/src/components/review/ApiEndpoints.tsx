"use client";

import { useMemo, useState } from "react";
import { Badge, Card, Select, Table, Td } from "@/components/ui";

export type Endpoint = { service: string; method: string; path: string; framework: string; file: string; line: number };
export type EndpointInventory = { total: number; truncated: boolean; by_service: Record<string, number>; endpoints: Endpoint[] };

/** Routes found in code and OpenAPI files, per service, each with its file and line (ASM-F-063). */
export function ApiEndpoints({ data }: { data?: EndpointInventory }) {
  const [service, setService] = useState("all");
  const services = useMemo(() => Object.keys(data?.by_service ?? {}).sort(), [data]);
  if (!data || data.total === 0) return null;
  const rows = data.endpoints.filter((e) => service === "all" || e.service === service);
  return (
    <Card
      title={`API endpoints (${data.total})`}
      actions={services.length > 1 && (
        <Select className="w-auto!" aria-label="Service" value={service} onChange={(e) => setService(e.target.value)}>
          <option value="all">All services</option>
          {services.map((s) => <option key={s} value={s}>{s} ({data.by_service[s]})</option>)}
        </Select>
      )}
    >
      <p className="mb-2 text-sm text-fg-muted">Declared in code (FastAPI, Flask, Django, Express-style, Spring, ASP.NET, Go) and in OpenAPI files. Routes built at run time are not listed.</p>
      <Table responsive head={["Service", "Method", "Path", "Source"]}>
        {rows.map((e) => (
          <tr key={`${e.service} ${e.method} ${e.path} ${e.framework}`}>
            <Td label="Service">{e.service}</Td>
            <Td label="Method"><Badge tone="slate">{e.method}</Badge></Td>
            <Td label="Path" className="font-mono text-xs [overflow-wrap:anywhere]">{e.path}</Td>
            <Td label="Source" className="font-mono text-xs [overflow-wrap:anywhere]">{e.file}:{e.line} · {e.framework}</Td>
          </tr>
        ))}
      </Table>
      {data.truncated && <p className="mt-2 text-xs text-fg-muted">Showing the first {data.endpoints.length} of {data.total} endpoints.</p>}
    </Card>
  );
}
