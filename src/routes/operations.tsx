import { createFileRoute } from "@tanstack/react-router";
import { RestaurantOperations } from "../components/restaurant-operations/restaurant-operations";
import styles from "../components/evidence-preview/evidence-preview.css?url";

export const Route = createFileRoute("/operations")({
  head: () => ({
    meta: [{ title: "Yamdy | Restaurant operations" }],
    links: [{ rel: "stylesheet", href: styles }],
  }),
  component: RestaurantOperations,
});
