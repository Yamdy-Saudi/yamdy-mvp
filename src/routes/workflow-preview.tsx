import { createFileRoute } from "@tanstack/react-router";
import { EvidencePreview } from "../components/evidence-preview/evidence-preview";
import previewStyles from "../components/evidence-preview/evidence-preview.css?url";

export const Route = createFileRoute("/workflow-preview")({
  head: () => ({
    meta: [{ title: "Yamdy | Order evidence workflow preview" }],
    links: [{ rel: "stylesheet", href: previewStyles }],
  }),
  component: EvidencePreview,
});
