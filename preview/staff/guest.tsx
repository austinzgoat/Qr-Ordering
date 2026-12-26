/** The customer page exactly as phones get it. Its requests go to the server in the page around it. */
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { httpApi } from "../../src/api/http.ts";
import { routes } from "../../src/app.tsx";
import { askOutside } from "./bridge.ts";
import { connectTo, findPictures } from "./browser.ts";

connectTo(askOutside());
findPictures();

const router = createMemoryRouter(routes(httpApi), { initialEntries: [location.hash.slice(1)] });
createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
