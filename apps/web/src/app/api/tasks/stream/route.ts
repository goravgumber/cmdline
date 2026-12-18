import { RunTaskRequestSchema } from "@cmdline/shared";
import { runServerlessTask } from "@/lib/serverlessAgent";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = RunTaskRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      try {
        send({ type: "planning", message: "Analyzing prompt and selecting tools..." });
        const record = await runServerlessTask(parsed.data);
        send({ type: "completed", message: record.cache.hit ? "Served from cache" : "Task completed", data: record });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : "Execution failed" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
