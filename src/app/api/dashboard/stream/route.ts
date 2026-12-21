import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const encoder = new TextEncoder();
  const initialCursorParam = Number(
    request.headers.get("last-event-id") || request.nextUrl.searchParams.get("lastEventId") || "0",
  );

  let cursor = Number.isFinite(initialCursorParam) ? initialCursorParam : 0;

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;

      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const abortHandler = () => {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      request.signal.addEventListener("abort", abortHandler);

      try {
        if (cursor === 0) {
          const latest = await prisma.systemEvent.findFirst({
            orderBy: { id: "desc" },
            select: { id: true },
          });
          cursor = latest?.id ?? 0;
        }

        send(`event: connected\ndata: ${JSON.stringify({ cursor })}\n\n`);

        let ticks = 0;
        while (!closed && ticks < 40) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          if (closed) break;

          ticks += 1;
          const newEvents = await prisma.systemEvent.findMany({
            where: { id: { gt: cursor } },
            orderBy: { id: "asc" },
            take: 100,
            select: { id: true, eventType: true },
          });

          if (newEvents.length > 0) {
            cursor = newEvents[newEvents.length - 1].id;
            send(
              `id: ${cursor}\nevent: update\ndata: ${JSON.stringify({
                cursor,
                events: newEvents,
              })}\n\n`,
            );
          } else if (ticks % 12 === 0) {
            send(`: heartbeat\n\n`);
          }
        }
      } catch {
        if (!closed) {
          send(`event: error\ndata: ${JSON.stringify({ message: "Stream interrupted" })}\n\n`);
        }
      } finally {
        request.signal.removeEventListener("abort", abortHandler);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // ignore
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
