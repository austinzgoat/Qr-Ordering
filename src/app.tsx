import { type RouteObject, ScrollRestoration, Outlet } from "react-router";
import type { ApiFactory } from "./api/types.ts";
import { LanguageProvider, useI18n } from "./i18n/index.tsx";
import { BasketPage } from "./pages/BasketPage.tsx";
import { ItemPage } from "./pages/ItemPage.tsx";
import { MenuPage } from "./pages/MenuPage.tsx";
import { Message } from "./pages/Message.tsx";
import { PlacedPage } from "./pages/PlacedPage.tsx";
import { TablePage } from "./pages/TablePage.tsx";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "./styles/tokens.css";
import "./styles/base.css";

/** The menu always reopens where the guest left it; every other page starts at the top. */
const MENU = /^\/t\/[^/]+\/[^/]+\/?$/;

function Root() {
  return (
    <LanguageProvider>
      <Outlet />
      <ScrollRestoration getKey={(location) => (MENU.test(location.pathname) ? location.pathname : location.key)} />
    </LanguageProvider>
  );
}

function ScanPage() {
  const { s } = useI18n();
  return <Message title={s.scanTitle}>{s.scanHint}</Message>;
}

/** Links on the QR codes look like /t/tondo/K7…: which restaurant, then that table's private token. */
export const routes = (createApi: ApiFactory): RouteObject[] => [
  {
    element: <Root />,
    children: [
      {
        path: "/t/:restaurant/:token",
        element: <TablePage createApi={createApi} />,
        children: [
          { index: true, element: <MenuPage /> },
          { path: "item/:itemId", element: <ItemPage /> },
          { path: "basket", element: <BasketPage /> },
          { path: "placed/:orderId", element: <PlacedPage /> },
        ],
      },
      { path: "*", element: <ScanPage /> },
    ],
  },
];
