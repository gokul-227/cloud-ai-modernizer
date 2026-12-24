"use client";

import { Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card } from "./ui";
import { absoluteApiUrl } from "@/lib/api";

export function CopyBlock({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState("");
  return (
    <>
      <pre tabIndex={0} aria-label={label} className="overflow-x-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100 dark:bg-slate-950">{text}</pre>
      <Button variant="secondary" className="mt-3" onClick={async () => {
        try { await navigator.clipboard.writeText(text); setStatus("Copied"); }
        catch { setStatus("Select the text above to copy it manually."); }
      }}>
        <Copy className="size-4" aria-hidden /> Copy {label}
      </Button>
      {status && <span className="ml-2" role="status">{status}</span>}
    </>
  );
}

export function McpSetup() {
  const snippet = JSON.stringify(
    { mcpServers: { "ai-software-modernizer": { type: "http", url: absoluteApiUrl("/mcp"), headers: { Authorization: "Bearer <your API key>" } } } },
    null,
    2,
  );
  return (
    <Card title="Connect your AI agent (MCP)">
      <p className="mb-3 text-fg-muted">
        Claude, Cursor, VS Code and other MCP clients can list projects, start reviews and work through findings. Create an{" "}
        <Link className="text-link hover:underline" href="/app/api-keys/">API key</Link> (its role limits what the agent can do), then add:
      </p>
      <p className="mb-3 text-xs text-fg-muted">
        The server reports its name as <code>ai-software-modernizer</code>. Before 24 December 2026 it was{" "}
        <code>cloud-ai-modernizer</code>; update any client allow-list that uses the old name.
      </p>
      <CopyBlock text={snippet} label="configuration" />
    </Card>
  );
}
