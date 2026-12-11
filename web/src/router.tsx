import { createBrowserRouter, Navigate } from "react-router-dom";

import { Layout } from "./components/Layout";
import { AccuracyPage } from "./pages/AccuracyPage";
import { AskPage } from "./pages/AskPage";
import { CaseLayout } from "./pages/CaseLayout";
import { DataPage } from "./pages/DataPage";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { PlanPage } from "./pages/PlanPage";
import { ResultPage } from "./pages/ResultPage";
import { RevealPage } from "./pages/RevealPage";
import { SettingsPage } from "./pages/SettingsPage";

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/ask", element: <AskPage /> },
      {
        path: "/v/:id",
        element: <CaseLayout />,
        children: [
          { index: true, element: <Navigate to="plan" replace /> },
          { path: "plan", element: <PlanPage /> },
          { path: "result", element: <ResultPage /> },
          { path: "reveal", element: <RevealPage /> },
        ],
      },
      { path: "/accuracy", element: <AccuracyPage /> },
      { path: "/data", element: <DataPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
