import React, { lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { Header } from "./components/Header";
import { SessionProvider } from "./contexts/SessionContext";
import { LogsProvider } from "./contexts/LogsContext";
import { LogsDrawer } from "./components/logs/LogsDrawer";
import SessionsPage from "./pages/SessionsPage";
import UploadPage from "./pages/UploadPage";
import SetupPage from "./pages/SetupPage";
import PhaseSearchPage from "./pages/SearchPage";
import AboutPage from "./pages/AboutPage";
import { NoBackendNotice } from "./components/NoBackendNotice";
import { UpdateNotice } from "./components/UpdateNotice";

// Gallery of components/kit, development only (removed in step 3 of the redesign)
const KitPage = import.meta.env.DEV ? lazy(() => import("./pages/KitPage")) : null;

const App: React.FC = () => {
  return (
    <Router>
      <SessionProvider>
        <LogsProvider>
          <div className="bg-background text-foreground flex h-screen flex-col overflow-hidden">
            <NoBackendNotice />
            <UpdateNotice />
            <Header />

            <main className="flex-1 overflow-auto px-4 py-8">
              <Routes>
                <Route path="/" element={<SessionsPage />} />
                <Route path="/upload" element={<UploadPage />} />
                <Route path="/setup" element={<SetupPage />} />
                <Route path="/search" element={<PhaseSearchPage />} />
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

            <LogsDrawer />
          </div>
        </LogsProvider>
      </SessionProvider>
    </Router>
  );
};

export default App;
