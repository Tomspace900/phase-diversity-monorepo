import React from "react";
import { BrowserRouter as Router, Route, Routes } from "react-router-dom";
import { Header } from "./components/Header";
import { NoBackendNotice } from "./components/NoBackendNotice";
import { UnsavedNotice } from "./components/UnsavedNotice";
import { UpdateNotice } from "./components/UpdateNotice";
import { LogsProvider } from "./contexts/LogsContext";
import { SearchProvider } from "./contexts/SearchContext";
import { SessionProvider } from "./contexts/SessionContext";
import { SetupProvider } from "./contexts/SetupContext";
import { UploadProvider } from "./contexts/UploadContext";
import AboutPage from "./pages/AboutPage";
import SearchPage from "./pages/SearchPage";
import SessionsPage from "./pages/SessionsPage";
import SetupPage from "./pages/SetupPage";
import UploadPage from "./pages/UploadPage";

const App: React.FC = () => (
  <Router>
    <SessionProvider>
      <LogsProvider>
        <SetupProvider>
          <SearchProvider>
            <UploadProvider>
              <div className="bg-background text-foreground flex h-screen flex-col overflow-hidden">
                <NoBackendNotice />
                <UpdateNotice />
                <Header />
                <UnsavedNotice />
                {/* Upload, Configure and Search fill it and scroll inside their own panels */}
                <main className="min-h-0 flex-1 overflow-auto">
                  <Routes>
                    <Route path="/" element={<SessionsPage />} />
                    <Route path="/upload" element={<UploadPage />} />
                    <Route path="/setup" element={<SetupPage />} />
                    <Route path="/search" element={<SearchPage />} />
                    <Route path="/about" element={<AboutPage />} />
                  </Routes>
                </main>
              </div>
            </UploadProvider>
          </SearchProvider>
        </SetupProvider>
      </LogsProvider>
    </SessionProvider>
  </Router>
);

export default App;
