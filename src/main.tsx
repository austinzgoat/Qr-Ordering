import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { httpApi } from "./api/http.ts";
import { routes } from "./app.tsx";

const router = createBrowserRouter([
  // Only staff load this part, so it costs the guests nothing.
  { path: "/staff/*", lazy: async () => ({ Component: (await import("./staff/StaffApp.tsx")).StaffApp }), HydrateFallback: () => null },
  ...routes(httpApi),
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
