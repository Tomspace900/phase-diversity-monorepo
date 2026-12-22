import React, { lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route, useLocation } from "react-router-dom";
import { Header } from "./components/Header";
import { SessionProvider } from "./contexts/SessionContext";
import { LogsProvider } from "./contexts/LogsContext";
import { SearchProvider } from "./contexts/SearchContext";
import { LogsDrawer } from "./components/logs/LogsDrawer";
import SessionsPage from "./pages/SessionsPage";
import UploadPage from "./pages/UploadPage";
import SetupPage from "./pages/SetupPage";
import SearchPage from "./pages/SearchPage";
import AboutPage from "./pages/AboutPage";
import { NoBackendNotice } from "./components/NoBackendNotice";
import { UpdateNotice } from "./components/UpdateNotice";
import { cn } from "./lib/utils";

// Gallery of components/kit, development only (removed in step 3 of the redesign)
const KitPage = import.meta.env.DEV ? lazy(() => import("./pages/KitPage")) : null;

// Pages of the new design that fill the window and scroll inside their own panels
const FULL_HEIGHT_PAGES = ["/search"];

const Main: React.FC = () => {
  const { pathname } = useLocation();
  return (
    <main
      className={cn(
        "min-h-0 flex-1 overflow-auto",
        !FULL_HEIGHT_PAGES.includes(pathname) && "px-4 py-8"
      )}
    >
      <Routes>
        <Route path="/" element={<SessionsPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/about" element={<AboutPage />} />
        {KitPage && (
          <Route
            path="/kit"
            element={
              <Suspense>
                <KitPage />
              </Suspense>
            }
          />
        )}
      </Routes>
    </main>
  );
};

const App: React.FC = () => {
  return (
    <Router>
      <SessionProvider>
        <LogsProvider>
          <SearchProvider>
            <div className="bg-background text-foreground flex h-screen flex-col overflow-hidden">
              <NoBackendNotice />
              <UpdateNotice />
              <Header />
              <Main />
              <LogsDrawer />
            </div>
          </SearchProvider>
        </LogsProvider>
      </SessionProvider>
    </Router>
  );
};

export default App;
