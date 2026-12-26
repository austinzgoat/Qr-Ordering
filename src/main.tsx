import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { httpApi } from "./api/http.ts";
import { routes } from "./app.tsx";

const router = createBrowserRouter(routes(httpApi));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
