import { studio } from "../studio";

export async function GET(request: Request) {
  const data = [{ id: "guide", owned_by: "Sample" }, { id: "text", owned_by: "Sample" }];
  try {
    const { models } = await studio("/api/v1/models", request.signal);
    if (!Array.isArray(models)) throw new Error("Invalid model list");
    for (const model of models) {
      if (model?.type === "llm" && typeof model.key === "string") {
        data.push({ id: model.key, owned_by: "LM Studio" });
      }
    }
    return Response.json({ data, defaultModel: "guide" });
  } catch {
    return Response.json({ data, defaultModel: "guide", warning: "LM Studio unavailable. Showing sample profiles only." });
  }
}
